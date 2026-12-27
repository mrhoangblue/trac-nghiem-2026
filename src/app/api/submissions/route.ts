import { fitsPaper, normalizePaperMode, readPaperStyle, resolvePaperStyle } from "@/utils/paperMode";
import { examCandidate } from "@/lib/classNumbering";
import { answerReleaseState, configuredReleaseState } from "@/lib/examAnswerRelease";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { attemptLimits, autoSubmitAt, essayStageFields, finiteNumber, gradeAnswers, submissionDeadline } from "@/lib/attemptSubmission";
import { recordSubmission } from "@/lib/examResults";
import { loadOwnSubmissions } from "@/lib/ownSubmissions";
import { verifyAuth } from "@/lib/verifyAuth";
import { attemptClock, essayWindowEnd, isLateAttempt } from "@/utils/attemptDeadline";
import { startPendingEssayReopen, uploadWindow } from "@/lib/essaySubmission";
import { pendingEssayReopen } from "@/utils/essayReset";
import { normalizeVersioning, paperVersioning, pickVersionCode, seatVersionCode, versionCodes } from "@/utils/examVersions";
import { readSheetId } from "@/utils/paperSheet";
import { isClassOnly } from "@/utils/examAudience";
import { parseExamDateTime, verifyExamPassword, type PasswordSecret } from "@/lib/examAccess";
import { resolveExamQuestions } from "@/lib/examAnswerKey";

export const runtime = "nodejs";

// Kiểm tra kiểu và độ dài của body trước khi dùng; giá trị số còn được kẹp lại ở phía dưới.
const SubmitExamBody = z.object({
  action: z.enum(["start", "submit"]).nullish(),
  examId: z.string().trim().min(1).max(128),
  submissionId: z.string().max(128).nullish(),
  studentName: z.string().max(400).nullish(),
  studentAvatar: z.string().max(2000).nullish(),
  answersJson: z.string().max(500_000).nullish(),
  cheatCount: z.number().nullish(),
  activityLog: z.array(z.unknown()).max(5000).nullish(),
  questionTimings: z.array(z.unknown()).max(5000).nullish(),
  totalElapsedSeconds: z.number().nullish(),
  idleBeforeSubmitSeconds: z.number().nullish(),
  lastInteractionAtSeconds: z.number().nullish(),
  isTeacherPreview: z.boolean().nullish(),
  exitedEarly: z.boolean().nullish(),
  password: z.string().max(200).nullish(),
  /** Cách thi giấy học sinh chọn; đề đã quy định cách làm thì máy chủ bỏ qua. */
  paper: z.enum(["copy", "self"]).nullish(),
  /** Số báo danh, mã đề em tô trên phiếu; null khi em đã bỏ phiếu sang làm từng câu. */
  sheet: z.object({ sbd: z.string().max(8), ma: z.string().max(4) }).nullish(),
});

function timestampMillis(value: unknown): number | null {
  return (value as { toMillis?: () => number } | null)?.toMillis?.() ?? null;
}

/** Đáp án gửi sau hạn, chỉ lưu khi khác bản đã chấm; kèm điểm Phần I–III nếu tính theo bản này. */
function lateAnswerFields(sent: ReturnType<typeof gradeAnswers>, gradedJson: string): { lateAnswersJson?: string; lateTotal?: number } {
  return sent.fields.answersJson === gradedJson ? {} : { lateAnswersJson: sent.fields.answersJson, lateTotal: sent.scores.total };
}

/** Giờ còn lại tính ở máy chủ, để đồng hồ sai trên máy học sinh không ảnh hưởng. */
function clockOf(exam: FirebaseFirestore.DocumentData, submission: FirebaseFirestore.DocumentData) {
  const now = Date.now();
  return attemptClock(attemptLimits(exam), timestampMillis(submission.examStartTime) ?? now, now);
}

function clampInteger(value: unknown, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(finiteNumber(value))));
}

function safeEvents(value: unknown): unknown[] {
  return Array.isArray(value) ? value.slice(0, 500) : [];
}


/** Giáo viên xem thử cũng phải tô phiếu như học sinh nên có một số báo danh mẫu. */
const PREVIEW_CANDIDATE = { number: "999901", className: "Xem thử" };

type StartDenial = { error: string; status: number };

/**
 * Kiểm tra quyền bắt đầu làm đề ở máy chủ (không tin việc client đã qua /access):
 * lớp được giao, giờ mở/đóng, mật khẩu, số lượt làm tối đa.
 */
async function checkStartAllowed(params: {
  examId: string;
  exam: FirebaseFirestore.DocumentData;
  uid: string;
  password: unknown;
  completedCount: number;
}): Promise<StartDenial | null> {
  const { examId, exam, uid, password, completedCount } = params;

  if (isClassOnly(exam.targetType, exam.targetClassIds)) {
    const targets = new Set<string>(exam.targetClassIds);
    const memberships = await adminDb.collection("classes").where("studentIds", "array-contains", uid).select().get();
    if (!memberships.docs.some((item) => targets.has(item.id))) {
      return { error: "NOT_IN_CLASS", status: 403 };
    }
  }

  const now = new Date();
  const opensAt = parseExamDateTime(exam.startTime);
  const closesAt = parseExamDateTime(exam.endTime);
  if (opensAt && now < opensAt) return { error: "NOT_OPEN", status: 403 };
  if (closesAt && now >= closesAt) return { error: "CLOSED", status: 403 };

  if (exam.requiresPassword) {
    if (typeof password !== "string" || !password) return { error: "PASSWORD_REQUIRED", status: 423 };
    const secretSnapshot = await adminDb.collection("exam_secrets").doc(examId).get();
    const secret = secretSnapshot.data() as PasswordSecret | undefined;
    if (!secret || !verifyExamPassword(password, secret)) return { error: "INVALID_PASSWORD", status: 403 };
  }

  const maxRetries = finiteNumber(exam.maxRetries, 1);
  if (maxRetries > 0 && completedCount >= maxRetries) {
    return { error: "MAX_RETRIES_REACHED", status: 403 };
  }
  return null;
}

async function submissionReceipt(id: string, exam: FirebaseFirestore.DocumentData, data: FirebaseFirestore.DocumentData) {
  const preview = data.isTeacherPreview === true;
  const release = await answerReleaseState(String(data.examId), exam, preview).catch((error) => {
    console.error("Check answer release failed:", error);
    return configuredReleaseState(exam, preview);
  });
  const scores = data.gradingStatus === "pending" ? null : data.scores ?? null;
  return {
    id,
    scores: release.released ? scores : null,
    totalScore: scores?.total ?? null,
    answersReleased: release.released && scores !== null,
    answerRelease: release.mode,
    releaseAtMillis: release.released ? null : release.releaseAtMillis,
  };
}

export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }
    const examId = request.nextUrl.searchParams.get("examId")?.trim();
    if (!examId) {
      return NextResponse.json({ error: "EXAM_ID_REQUIRED" }, { status: 400 });
    }

    // Truy vấn ngay theo chủ bài ở máy chủ, không đọc bài của học sinh khác.
    const owned = (await loadOwnSubmissions(examId, authUser.email))
      .map((document) => ({ id: document.id, data: document.data() }));
    const completedCount = owned.filter(({ data }) =>
      data.status === "COMPLETED" && data.isTeacherPreview !== true
    ).length;
    // Lần nộp gần nhất: bìa đề nhắc điểm cũ và cho mở lại bài.
    const last = owned.filter(({ data }) => data.status === "COMPLETED" && data.isTeacherPreview !== true)
      .sort((left, right) => (timestampMillis(right.data.submittedAt) ?? 0) - (timestampMillis(left.data.submittedAt) ?? 0))[0];
    const inProgress = owned
      .filter(({ data }) => data.status === "IN_PROGRESS")
      .sort((left, right) => (
        timestampMillis(right.data.lastActivityAt)
        ?? timestampMillis(right.data.examStartTime)
        ?? 0
      ) - (
        timestampMillis(left.data.lastActivityAt)
        ?? timestampMillis(left.data.examStartTime)
        ?? 0
      ))[0];
    // Bài đã nộp Phần I–III, còn trong thời gian bổ sung ảnh tự luận: tải lại trang thì quay về bước nộp ảnh.
    let essayStage = owned.find(({ data }) => uploadWindow(data).open && data.status === "COMPLETED");
    // Giáo viên reset tự luận: học sinh mở bài lúc này mới bắt đầu tính giờ nộp.
    const pendingReopen = essayStage ? null : owned.find(({ data }) => pendingEssayReopen(data, Date.now()));
    if (pendingReopen) {
      const started = await startPendingEssayReopen(adminDb.collection("submissions").doc(pendingReopen.id));
      if (started && uploadWindow(started).open) essayStage = { id: pendingReopen.id, data: started };
    }

    const examFields = (await adminDb.getAll(adminDb.collection("exams").doc(examId), { fieldMask: ["duration", "endTime", "targetClassIds", "classIds", "authorEmail"] }))[0]?.data();
    const inProgressExam = examFields ?? {};
    // Đang làm dở thì giữ đúng số báo danh lúc bắt đầu, dù giáo viên vừa xếp lại số.
    const candidate = typeof inProgress?.data.studentNumber === "string"
      ? { number: inProgress.data.studentNumber, className: String(inProgress.data.studentClassName ?? "") }
      : authUser.role !== "student" ? PREVIEW_CANDIDATE : examFields ? await examCandidate(examFields, authUser.uid) : null;

    return NextResponse.json({
      completedCount,
      candidate,
      previous: last ? {
        id: last.id,
        total: last.data.gradingStatus !== "pending" && typeof last.data.scores?.total === "number" ? last.data.scores.total : null,
      } : null,
      essayUpload: essayStage ? {
        id: essayStage.id,
        uploadDeadlineMillis: uploadWindow(essayStage.data).deadline,
      } : null,
      inProgress: inProgress ? {
        id: inProgress.id,
        answersJson: typeof inProgress.data.answersJson === "string" ? inProgress.data.answersJson : "{}",
        ...clockOf(inProgressExam, inProgress.data),
        activityLog: safeEvents(inProgress.data.activityLog),
        questionTimings: safeEvents(inProgress.data.questionTimings),
        lastInteractionAtSeconds: clampInteger(inProgress.data.lastInteractionAtSeconds, 0, 7 * 24 * 60 * 60),
        currentQuestionIndex: clampInteger(inProgress.data.currentQuestionIndex, 0, 299),
        examCode: typeof inProgress.data.examCode === "string" ? inProgress.data.examCode : null,
        paper: readPaperStyle(inProgress.data.paperStyle),
        versioning: inProgress.data.examVersioning ?? null,
        sheet: readSheetId(inProgress.data.sheet),
      } : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/submissions failed:", error);
    return NextResponse.json({ error: "SUBMISSION_STATE_LOAD_FAILED" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }

    const parsedBody = SubmitExamBody.safeParse(await request.json().catch(() => null));
    if (!parsedBody.success) {
      return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }
    const body = parsedBody.data;
    const examId = body.examId;

    const examSnapshot = await adminDb.collection("exams").doc(examId).get();
    if (!examSnapshot.exists) {
      return NextResponse.json({ error: "EXAM_NOT_FOUND" }, { status: 404 });
    }
    const exam = examSnapshot.data() ?? {};
    // Chấm trên đúng bộ câu hỏi mà học sinh được nhận (xem examAnswerKey).
    const questions = resolveExamQuestions(exam);

    if (body.action === "start") {
      const isStaff = ["admin", "mod"].includes(authUser.role);
      const isTeacherPreview = Boolean(body.isTeacherPreview && isStaff);
      const ownSubmissions = await loadOwnSubmissions(examId, authUser.email);
      const existing = ownSubmissions.find((document) => {
        const data = document.data();
        return data.status === "IN_PROGRESS"
          && Boolean(data.isTeacherPreview) === isTeacherPreview;
      });
      if (existing) {
        const examCode = existing.data().examCode;
        return NextResponse.json({ id: existing.id, resumed: true, examCode: typeof examCode === "string" ? examCode : null, ...clockOf(exam, existing.data()) });
      }
      let completedCount = 0;
      if (!isStaff) {
        completedCount = ownSubmissions.filter((document) => {
          const data = document.data();
          return data.status === "COMPLETED"
            && data.isTeacherPreview !== true;
        }).length;
        const denial = await checkStartAllowed({
          examId,
          exam,
          uid: authUser.uid,
          password: body.password,
          completedCount,
        });
        if (denial) return NextResponse.json({ error: denial.error }, { status: denial.status });
      }
      const paper = resolvePaperStyle(normalizePaperMode(exam.paperMode), fitsPaper(questions), body.paper ?? null);
      const candidate = isStaff ? PREVIEW_CANDIDATE : await examCandidate(exam, authUser.uid);
      const teacherVersions = versionCodes(exam.versioning);
      const examVersioning = paper ? paperVersioning(exam.versioning, questions) : normalizeVersioning(exam.versioning);
      let examCode: string | null;
      if (teacherVersions.length > 0) {
        // Đề trộn nhiều mã: chia đều mã cho các lượt làm của đề này.
        // Phải đếm mã của mọi học sinh, không chỉ bài của em này; chỉ đọc đúng trường mã đề.
        const used = await adminDb.collection("submissions").where("examId", "==", examId).select("examCode").get();
        examCode = pickVersionCode(teacherVersions, used.docs.map((document) => document.data().examCode as string | undefined));
      } else {
        // Thi giấy tự trộn: em trong lớp nhận mã theo số thứ tự, em ngoài lớp nhận mã ngẫu nhiên.
        const roll = candidate && !isStaff ? Number(candidate.number.slice(4)) : Math.floor(Math.random() * 1000);
        examCode = seatVersionCode(versionCodes(examVersioning), roll, completedCount);
      }

      const sessionRef = adminDb.collection("submissions").doc();
      await sessionRef.set({
        examId,
        examTitle: String(exam.title ?? "Bài thi"),
        studentName: String(body.studentName ?? "Học sinh").slice(0, 160),
        uid: authUser.uid,
        studentEmail: authUser.email,
        studentAvatar: String(body.studentAvatar ?? "").slice(0, 1000),
        status: "IN_PROGRESS",
        examStartTime: FieldValue.serverTimestamp(),
        activityLog: [],
        questionTimings: [],
        lastInteractionAtSeconds: 0,
        currentQuestionIndex: 0,
        // Giữ cách trộn cùng bài làm: giáo viên đổi cài đặt sau này thì bài vẫn mở lại đúng bản đề.
        ...(examCode ? { examCode, examVersioning } : {}),
        ...(paper ? { paperStyle: paper, sheetRequired: true } : {}),
        ...(candidate ? { studentNumber: candidate.number, studentClassName: candidate.className } : {}),
        ...(isTeacherPreview ? { isTeacherPreview: true } : { autoSubmitAt: autoSubmitAt(exam, Date.now()) }),
      });
      return NextResponse.json({ id: sessionRef.id, resumed: false, examCode, versioning: examCode ? examVersioning : null, paper, candidate, ...attemptClock(attemptLimits(exam), Date.now(), Date.now()) }, { status: 201 });
    }

    const callerIsStaff = ["admin", "mod"].includes(authUser.role);
    // Bài nộp phải gắn với một phiên đã bắt đầu qua action "start" (đã qua kiểm tra
    // giờ/lớp/mật khẩu/lượt làm). Giáo viên xem thử thì được tạo mới như trước.
    let sessionRef: FirebaseFirestore.DocumentReference | null = null;
    let sessionData: FirebaseFirestore.DocumentData | null = null;
    const requestedId = body.submissionId?.trim();
    if (requestedId) {
      const candidate = adminDb.collection("submissions").doc(requestedId);
      const candidateSnapshot = await candidate.get();
      const candidateData = candidateSnapshot.data();
      const ownedByCaller = candidateSnapshot.exists
        && String(candidateData?.studentEmail ?? "").toLowerCase() === authUser.email.toLowerCase()
        && (!candidateData?.uid || candidateData.uid === authUser.uid)
        && candidateData?.examId === examId;
      if (ownedByCaller && candidateData?.status === "COMPLETED") {
        // Gửi lại do mạng chập chờn: trả kết quả đã chấm, không chấm/ghi đè lần hai.
        // Máy chủ đã nộp thay lúc em mất mạng: giữ đáp án gửi trễ để giáo viên đối chiếu.
        if (candidateData.autoSubmitted === true && !candidateData.lateAnswersJson && body.answersJson) {
          try {
            const fields = lateAnswerFields(gradeAnswers(exam, body.answersJson, questions), String(candidateData.answersJson ?? ""));
            if (fields.lateAnswersJson) await candidate.update(fields);
          } catch (error) {
            console.error("Keep late answers failed:", error);
          }
        }
        const savedUpload = uploadWindow(candidateData);
        if (savedUpload.open) {
          return NextResponse.json({ id: candidate.id, essayUpload: { uploadDeadlineMillis: savedUpload.deadline } });
        }
        // Đề tự luận chưa chấm xong thì chưa công bố điểm tạm tính.
        return NextResponse.json(await submissionReceipt(candidate.id, exam, candidateData));
      }
      if (ownedByCaller && candidateData?.status === "IN_PROGRESS") {
        sessionRef = candidate;
        sessionData = candidateData;
      }
    }
    if (!sessionRef && !callerIsStaff) {
      return NextResponse.json({ error: "SESSION_NOT_FOUND" }, { status: 409 });
    }

    // Quá hạn (đã bù 2 phút cho mạng chậm): chấm theo đáp án máy chủ lưu được trước hạn,
    // đáp án gửi trễ giữ riêng để giáo viên đối chiếu.
    const deadline = sessionData ? submissionDeadline(exam, sessionData) : null;
    const now = Date.now();
    const late = !callerIsStaff && isLateAttempt(deadline, now);
    const sentAnswers = body.answersJson ?? "{}";
    const storedAnswers = typeof sessionData?.answersJson === "string" ? sessionData.answersJson : "{}";
    let graded: ReturnType<typeof gradeAnswers>;
    let sent: ReturnType<typeof gradeAnswers>;
    try {
      sent = gradeAnswers(exam, sentAnswers, questions);
      graded = late ? gradeAnswers(exam, storedAnswers, questions) : sent;
    } catch {
      return NextResponse.json({ error: "INVALID_ANSWERS" }, { status: 400 });
    }
    const { scores } = graded;
    const uploadDeadline = graded.essayExam ? Timestamp.fromMillis(essayWindowEnd(late ? deadline : null, now)) : null;

    const isStaff = ["admin", "mod"].includes(authUser.role);
    const isTeacherPreview = Boolean(body.isTeacherPreview && isStaff);
    const payload = {
      examId,
      examTitle: String(exam.title ?? "Bài thi"),
      studentName: String(body.studentName ?? "Học sinh").slice(0, 160),
      uid: authUser.uid,
      studentEmail: authUser.email,
      studentAvatar: String(body.studentAvatar ?? "").slice(0, 1000),
      status: "COMPLETED",
      submittedAt: FieldValue.serverTimestamp(),
      ...graded.fields,
      ...(sessionRef ? { autoSubmitAt: FieldValue.delete() } : {}),
      ...(late ? { lateSeconds: Math.round((now - deadline!) / 1000), ...lateAnswerFields(sent, graded.fields.answersJson) } : {}),
      cheatCount: clampInteger(body.cheatCount, 0, 10_000),
      activityLog: safeEvents(body.activityLog),
      questionTimings: safeEvents(body.questionTimings),
      totalElapsedSeconds: clampInteger(body.totalElapsedSeconds, 0, 7 * 24 * 60 * 60),
      idleBeforeSubmitSeconds: clampInteger(body.idleBeforeSubmitSeconds, 0, 7 * 24 * 60 * 60),
      lastInteractionAtSeconds: clampInteger(body.lastInteractionAtSeconds, 0, 7 * 24 * 60 * 60),
      ...(isTeacherPreview ? { isTeacherPreview: true } : {}),
      ...(body.exitedEarly ? { exitedEarly: true } : {}),
      ...(sessionData?.paperStyle && body.sheet !== undefined ? (body.sheet ? { sheet: readSheetId(body.sheet) } : { leftPaper: true }) : {}),
      ...(uploadDeadline ? essayStageFields(exam, uploadDeadline) : {}),
    };

    const submissionRef = sessionRef ?? adminDb.collection("submissions").doc();
    // merge giữ nguyên essay.files đã tải trong lúc làm bài.
    await submissionRef.set(payload, { merge: true });

    if (!isTeacherPreview) {
      await recordSubmission({
        examId, uid: authUser.uid, email: authUser.email ?? "", name: payload.studentName, submissionId: submissionRef.id,
        total: uploadDeadline ? null : scores.total,
      }).catch((error) => console.error("Record exam result failed:", error));
    }

    if (uploadDeadline) {
      // Không trả điểm: học sinh chỉ thấy kết quả khi giáo viên chấm xong.
      return NextResponse.json({ id: submissionRef.id, essayUpload: { uploadDeadlineMillis: uploadDeadline.toMillis() } });
    }
    return NextResponse.json(await submissionReceipt(submissionRef.id, exam, payload));
  } catch (error) {
    console.error("POST /api/submissions failed:", error);
    return NextResponse.json({ error: "SUBMISSION_SAVE_FAILED" }, { status: 500 });
  }
}
