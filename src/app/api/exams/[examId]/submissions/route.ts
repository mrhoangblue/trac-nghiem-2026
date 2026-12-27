import { sheetProblems } from "@/utils/paperSheet";
import { NextRequest, NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { autoSubmitAttempt } from "@/lib/attemptSubmission";
import { GRADING_DRAFTS_COLLECTION } from "@/lib/essaySubmission";
import { aiGradingConfigured } from "@/lib/aiGrading";
import { sweepAutoGradesInBackground } from "@/lib/essayGrading";
import { refreshResultForSubmission } from "@/lib/examResults";
import { deleteFromR2 } from "@/lib/r2Storage";
import { verifyAuth, type AuthContextData } from "@/lib/verifyAuth";
import { hasEssayPart } from "@/utils/examStructure";
import { essayFileKeysOf, essayOpenWindowMinutes, essayResetMinutes, pickEssayResetTarget } from "@/utils/essayReset";

export const runtime = "nodejs";
// Lượt quét bài chờ AI chấm chạy sau khi đã trả lời.
export const maxDuration = 300;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> },
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }
    const { examId } = await params;
    const examSnapshot = await adminDb.collection("exams").doc(examId).get();
    if (!examSnapshot.exists) {
      return NextResponse.json({ error: "EXAM_NOT_FOUND" }, { status: 404 });
    }
    const exam = examSnapshot.data() ?? {};
    if (
      authUser.role !== "admin"
      && String(exam.authorEmail ?? "").toLowerCase() !== authUser.email.toLowerCase()
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const classId = request.nextUrl.searchParams.get("classId")?.trim();
    // Màn hình chấm tự luận hiện cả bài thử của giáo viên (Chế độ học sinh) để kiểm tra luồng chấm.
    const includePreview = request.nextUrl.searchParams.get("includePreview") === "1";
    let classStudentEmails: Set<string> | null = null;
    let classStudentIds: Set<string> | null = null;
    if (classId) {
      const classSnapshot = await adminDb.collection("classes").doc(classId).get();
      if (!classSnapshot.exists) return NextResponse.json({ error: "CLASS_NOT_FOUND" }, { status: 404 });
      const classData = classSnapshot.data() ?? {};
      if (authUser.role !== "admin" && classData.teacherId !== authUser.uid) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const assignedClassIds = [...(Array.isArray(exam.targetClassIds) ? exam.targetClassIds : []), ...(Array.isArray(exam.classIds) ? exam.classIds : [])];
      if (!assignedClassIds.includes(classId)) {
        return NextResponse.json({ error: "EXAM_NOT_ASSIGNED_TO_CLASS" }, { status: 403 });
      }
      const studentIds: string[] = Array.isArray(classData.studentIds)
        ? classData.studentIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
        : [];
      classStudentIds = new Set(studentIds);
      const [profiles, members] = await Promise.all([
        studentIds.length ? adminDb.getAll(...studentIds.map((id) => adminDb.collection("users").doc(id))) : Promise.resolve([]),
        adminDb.collection("class_members").where("classId", "==", classId).get(),
      ]);
      const membershipEmails = new Map(members.docs.map((member) => [member.data().studentId, member.data().studentEmail]));
      classStudentEmails = new Set(profiles.map((profile) => String(profile.data()?.email ?? membershipEmails.get(profile.id) ?? "").trim().toLowerCase()).filter(Boolean));
    }

    // Phần I: thứ tự câu và đáp án đúng, để thống kê học sinh chọn nhầm phương án nào.
    // Đề trộn mã đảo thứ tự phương án theo từng mã nên không gộp được.
    const versioned = (exam.versioning as { enabled?: unknown } | undefined)?.enabled === true;
    const p1Questions = (Array.isArray(exam.questions) ? exam.questions as Array<{ id?: unknown; type?: unknown; correctAnswer?: unknown }> : [])
      .filter((question) => question?.type === "multiple_choice");
    const p1Correct = versioned ? [] : p1Questions.map((question) => (typeof question.correctAnswer === "number" ? question.correctAnswer : null));
    const p1ChoicesOf = (submission: Record<string, unknown>): Array<number | null> | null => {
      // answersJson luôn theo thứ tự gốc, nên bài thi giấy tự trộn vẫn gộp được với bài làm từng câu.
      if (versioned || typeof submission.answersJson !== "string") return null;
      try {
        const answers = (JSON.parse(submission.answersJson) as { p1Ans?: Record<string, unknown> }).p1Ans ?? {};
        return p1Questions.map((question) => {
          const choice = answers[String(question.id)];
          return typeof choice === "number" && Number.isInteger(choice) ? choice : null;
        });
      } catch {
        return null;
      }
    };

    const loadSubmissions = () => adminDb.collection("submissions").where("examId", "==", examId).get();
    let snapshot = await loadSubmissions();
    // Lượt bỏ dở đã quá hạn: nộp thay ngay để giáo viên thấy, không đợi lượt quét hằng ngày.
    const expired = snapshot.docs.filter((document) => {
      const due = document.data().autoSubmitAt;
      return due instanceof Timestamp && due.toMillis() <= Date.now();
    }).slice(0, 50);
    if (expired.length > 0) {
      const done = await Promise.all(expired.map((document) => autoSubmitAttempt(document.ref, exam)
        .catch((error) => { console.error("Auto submit failed:", document.id, error); return false; })));
      if (done.some(Boolean)) snapshot = await loadSubmissions();
    }
    const submissions = snapshot.docs
      .map((document) => ({ id: document.id, ...document.data() } as Record<string, unknown> & { id: string }))
      .filter((submission) => (
        (submission.status === "COMPLETED" || typeof submission.status !== "string")
        && (includePreview || submission.isTeacherPreview !== true)
        && (!classId || (
          (!submission.classId || submission.classId === classId)
          && (typeof submission.studentId === "string" && submission.studentId
            ? classStudentIds!.has(submission.studentId)
            : classStudentEmails!.has(String(submission.studentEmail ?? "").trim().toLowerCase()))
        ))
      ))
      .map((submission) => ({
        id: submission.id,
        studentName: submission.studentName ?? "Học sinh",
        studentEmail: submission.studentEmail ?? "—",
        studentAvatar: submission.studentAvatar ?? "",
        sheetProblems: sheetProblems(submission),
        studentNumber: typeof submission.studentNumber === "string" ? submission.studentNumber : null,
        submittedAtMillis: (submission.submittedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? null,
        scores: submission.scores && typeof submission.scores === "object"
          ? submission.scores
          : { p1: 0, p2: 0, p3: 0, total: 0 },
        part1Results: Array.isArray(submission.part1Results) ? submission.part1Results : [],
        part2Results: Array.isArray(submission.part2Results) ? submission.part2Results : [],
        part3Results: Array.isArray(submission.part3Results) ? submission.part3Results : [],
        cheatCount: Number(submission.cheatCount ?? 0),
        lateSeconds: Number(submission.lateSeconds ?? 0),
        autoSubmitted: submission.autoSubmitted === true,
        lateTotal: typeof submission.lateTotal === "number" ? submission.lateTotal : null,
        totalElapsedSeconds: Number(submission.totalElapsedSeconds ?? 0),
        idleBeforeSubmitSeconds: Number(submission.idleBeforeSubmitSeconds ?? 0),
        gradingStatus: submission.gradingStatus === "pending" || submission.gradingStatus === "graded" ? submission.gradingStatus : null,
        essayFileCount: Array.isArray((submission.essay as { files?: unknown[] } | undefined)?.files)
          ? (submission.essay as { files: unknown[] }).files.length
          : 0,
        isTeacherPreview: submission.isTeacherPreview === true,
        gradedByAi: submission.gradingStatus === "graded" && (submission.grading as { byAi?: unknown } | undefined)?.byAi === true,
        autoGradePending: submission.gradingStatus === "pending" && Boolean(submission.autoGradeDueAt),
        examCode: typeof submission.examCode === "string" ? submission.examCode : null,
        studentId: typeof submission.studentId === "string" && submission.studentId
          ? submission.studentId
          : typeof submission.uid === "string" ? submission.uid : null,
        p1Choices: p1ChoicesOf(submission),
      }));

    // Các lớp được giao đề mà người gọi quản lý, kèm danh sách học sinh: dùng để
    // lọc theo lớp, so sánh lớp và biết ai chưa nộp.
    const assignedIds = Array.from(new Set([
      ...(Array.isArray(exam.targetClassIds) ? exam.targetClassIds : []),
      ...(Array.isArray(exam.classIds) ? exam.classIds : []),
    ].filter((value: unknown): value is string => typeof value === "string" && value.length > 0))).slice(0, 30);
    const classSnapshots = assignedIds.length
      ? await adminDb.getAll(...assignedIds.map((value) => adminDb.collection("classes").doc(value)))
      : [];
    const classes = await Promise.all(classSnapshots
      .filter((item) => item.exists && (authUser.role === "admin" || item.data()?.teacherId === authUser.uid))
      .map(async (item) => {
        const data = item.data() ?? {};
        const ids: string[] = (Array.isArray(data.studentIds) ? data.studentIds : [])
          .filter((value: unknown): value is string => typeof value === "string" && value.length > 0)
          .slice(0, 300);
        const profiles = ids.length
          ? await adminDb.getAll(...ids.map((value) => adminDb.collection("users").doc(value)), { fieldMask: ["fullName", "displayName", "email"] })
          : [];
        return {
          id: item.id,
          name: typeof data.name === "string" ? data.name : "Lớp học",
          students: profiles.map((profile) => ({
            uid: profile.id,
            name: String(profile.data()?.fullName ?? profile.data()?.displayName ?? profile.data()?.email ?? "Học sinh"),
            email: String(profile.data()?.email ?? ""),
          })),
        };
      }));
    classes.sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true }));

    sweepAutoGradesInBackground();
    return NextResponse.json({ submissions, classes, p1Correct, aiAutoGrade: exam.aiAutoGrade === true, aiConfigured: aiGradingConfigured() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/exams/[examId]/submissions failed:", error);
    return NextResponse.json({ error: "SUBMISSIONS_LOAD_FAILED" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> },
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }

    const { examId } = await params;
    const examSnapshot = await adminDb.collection("exams").doc(examId).get();
    if (!examSnapshot.exists) {
      return NextResponse.json({ error: "EXAM_NOT_FOUND" }, { status: 404 });
    }
    const exam = examSnapshot.data() ?? {};
    if (
      authUser.role !== "admin"
      && String(exam.authorEmail ?? "").toLowerCase() !== authUser.email.toLowerCase()
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const body = await request.json().catch(() => null) as { studentEmail?: unknown; scope?: unknown; minutes?: unknown; openWithin?: unknown; openWithinUnit?: unknown } | null;
    const studentEmail = typeof body?.studentEmail === "string"
      ? body.studentEmail.trim().toLowerCase()
      : "";
    if (!studentEmail || studentEmail.length > 320) {
      return NextResponse.json({ error: "STUDENT_EMAIL_REQUIRED" }, { status: 400 });
    }
    const scope = body?.scope === "essay" ? "essay" : "all";

    // Query by examId only to avoid requiring a fragile composite index, then
    // enforce the selected student and exclude teacher-preview submissions.
    const snapshot = await adminDb.collection("submissions").where("examId", "==", examId).get();
    const documents = snapshot.docs.filter((document) => {
      const submission = document.data();
      return String(submission.studentEmail ?? "").trim().toLowerCase() === studentEmail
        && submission.isTeacherPreview !== true;
    });

    if (scope === "essay") {
      return await resetEssay({ examId, exam, studentEmail, documents, minutes: body?.minutes, openWithin: body?.openWithin, openWithinUnit: body?.openWithinUnit, authUser });
    }

    // Firestore batches support at most 500 writes. Mỗi lượt xoá 4 tài liệu
    // (bài nộp + chấm nháp + ghi chú chấm + chấm AI), nên chia 100 lượt một lô.
    for (let offset = 0; offset < documents.length; offset += 100) {
      const batch = adminDb.batch();
      documents.slice(offset, offset + 100).forEach((document) => {
        batch.delete(document.ref);
        essayGradingRefs(document.id).forEach((ref) => batch.delete(ref));
      });
      await batch.commit();
    }

    // Ảnh bài làm tự luận không còn bài nào dùng: xoá khỏi kho sau khi đã xoá bài.
    const deletedFiles = await deleteEssayFiles(essayFileKeysOf(documents.map((document) => document.data())));
    if (documents[0]) {
      await refreshResultForSubmission(examId, documents[0].data())
        .catch((error) => console.error("Refresh exam result after reset failed:", error));
    }

    await recordResetAudit({
      examId,
      examTitle: String(exam.title ?? "Bài thi"),
      studentEmail,
      scope: "all",
      deletedSubmissionCount: documents.length,
      deletedSubmissionIds: documents.slice(0, 100).map((document) => document.id),
      deletedEssayFileCount: deletedFiles,
      resetByUid: authUser.uid,
      resetByEmail: authUser.email,
    });

    return NextResponse.json({ success: true, deletedCount: documents.length, deletedFileCount: deletedFiles });
  } catch (error) {
    console.error("DELETE /api/exams/[examId]/submissions failed:", error);
    return NextResponse.json({ error: "SUBMISSION_RESET_FAILED" }, { status: 500 });
  }
}

type SubmissionDocument = FirebaseFirestore.QueryDocumentSnapshot;

/** Dữ liệu chấm tự luận lưu ngoài bài nộp: điểm nháp, ghi chú trên ảnh, kết quả chấm AI. */
function essayGradingRefs(submissionId: string) {
  return [GRADING_DRAFTS_COLLECTION, "essay_annotations", "essay_ai_grading"]
    .map((collection) => adminDb.collection(collection).doc(submissionId));
}

/** Xoá ảnh khỏi kho; một tệp lỗi không làm hỏng việc reset. Trả số tệp đã xoá. */
async function deleteEssayFiles(keys: string[]): Promise<number> {
  const results = await Promise.allSettled(keys.map((key) => deleteFromR2(key)));
  results.forEach((result, index) => {
    if (result.status === "rejected") console.error(`Delete essay file ${keys[index]} failed:`, result.reason);
  });
  return results.filter((result) => result.status === "fulfilled").length;
}

async function recordResetAudit(entry: Record<string, unknown>): Promise<void> {
  await adminDb.collection("submission_reset_audits").add({ ...entry, resetAt: FieldValue.serverTimestamp() }).catch((auditError) => {
    // The reset itself has already completed. A temporary audit-write issue
    // must not make the UI report that the reset failed.
    console.error("Failed to record submission reset audit:", auditError);
  });
}

/**
 * Reset riêng Phần IV: giữ bài trắc nghiệm, xoá ảnh và điểm tự luận. Chưa tính
 * giờ ngay: học sinh có `openWithin` để mở bài, mở rồi mới tính `minutes` phút nộp.
 */
async function resetEssay(input: {
  examId: string;
  exam: FirebaseFirestore.DocumentData;
  studentEmail: string;
  documents: SubmissionDocument[];
  minutes: unknown;
  openWithin: unknown;
  openWithinUnit: unknown;
  authUser: AuthContextData;
}) {
  const { examId, exam, studentEmail, documents, authUser } = input;
  if (!hasEssayPart(exam.structure)) {
    return NextResponse.json({ error: "NO_ESSAY_PART" }, { status: 400 });
  }
  const target = pickEssayResetTarget(documents.map((document) => {
    const data = document.data();
    return { id: document.id, data, document, submittedAtMillis: data.submittedAt instanceof Timestamp ? data.submittedAt.toMillis() : 0 };
  }));
  if (!target) return NextResponse.json({ error: "NO_ESSAY_SUBMISSION" }, { status: 404 });

  const data = target.data;
  const minutes = essayResetMinutes(input.minutes);
  const openWithinMinutes = essayOpenWindowMinutes(input.openWithin, input.openWithinUnit);
  const openBy = Timestamp.fromMillis(Date.now() + openWithinMinutes * 60 * 1000);
  const scores = (data.scores ?? {}) as Record<string, unknown>;
  const autoTotal = Math.round((Number(scores.p1 ?? 0) + Number(scores.p2 ?? 0) + Number(scores.p3 ?? 0)) * 100) / 100;

  const batch = adminDb.batch();
  batch.update(target.document.ref, {
    gradingStatus: "pending",
    grading: FieldValue.delete(),
    "scores.p4": null,
    "scores.total": autoTotal,
    "essay.files": [],
    // Không có hạn nộp cho tới khi học sinh mở bài (xem startPendingEssayReopen).
    "essay.uploadDeadline": FieldValue.delete(),
    "essay.finalizedAt": FieldValue.delete(),
    "essay.uploadedAt": FieldValue.delete(),
    autoGradeDueAt: FieldValue.delete(),
    autoGradeAttempts: FieldValue.delete(),
    "essay.reopen": { minutes, openBy, reopenedAt: FieldValue.serverTimestamp(), reopenedBy: authUser.email },
  });
  essayGradingRefs(target.id).forEach((ref) => batch.delete(ref));
  await batch.commit();

  const deletedFiles = await deleteEssayFiles(essayFileKeysOf([data]));
  await refreshResultForSubmission(examId, data)
    .catch((error) => console.error("Refresh exam result after essay reset failed:", error));

  await recordResetAudit({
    examId,
    examTitle: String(exam.title ?? "Bài thi"),
    studentEmail,
    scope: "essay",
    submissionId: target.id,
    reopenMinutes: minutes,
    openWithinMinutes,
    deletedEssayFileCount: deletedFiles,
    resetByUid: authUser.uid,
    resetByEmail: authUser.email,
  });

  return NextResponse.json({
    success: true,
    submissionId: target.id,
    deletedFileCount: deletedFiles,
    minutes,
    openByMillis: openBy.toMillis(),
  });
}
