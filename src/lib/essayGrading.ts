import "server-only";
/**
 * Chấm Phần IV tự luận: AI chấm nháp, công bố điểm và báo cho học sinh. Dùng
 * chung cho màn chấm của giáo viên và chế độ "AI chấm và công bố ngay".
 */
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { AiGradingError, aiGradingConfigured, gradeEssayWithAI, type AiGradingQuestion } from "@/lib/aiGrading";
import { ESSAY_ATTACH_GRACE_MS, GRADING_DRAFTS_COLLECTION, essayFiles, millis, uploadWindow } from "@/lib/essaySubmission";
import { answerReleaseState } from "@/lib/examAnswerRelease";
import { resolveExamQuestions } from "@/lib/examAnswerKey";
import { recordGrade, submissionOwnerUid } from "@/lib/examResults";
import { adminDb } from "@/lib/firebaseAdmin";
import { notifyUsers } from "@/lib/notifications";
import type { AiGradingResult } from "@/utils/aiGradingTypes";
import { decideEssayAutoPublish, HOLD_REASON_TEXT, type HoldReason } from "@/utils/autoGradeDecision";
import { essayQuestionPoints } from "@/utils/examStructure";

type Data = FirebaseFirestore.DocumentData;

/** Kết quả AI lưu riêng, không nằm trong tài liệu bài nộp. */
export const ESSAY_AI_COLLECTION = "essay_ai_grading";
/** Mỗi bài chỉ chạy một lượt chấm AI tại một thời điểm; lượt treo quá lâu coi như đã hỏng. */
const RUNNING_LOCK_MS = 5 * 60 * 1000;
const AUTO_RETRY_MS = 10 * 60 * 1000;
const AUTO_MAX_ATTEMPTS = 3;

export class EssayGradingError extends Error {
  constructor(public code: "NO_FILES" | "NO_ESSAY_QUESTIONS" | "SUBMISSION_CHANGED") { super(code); }
}

const round = (value: number) => Math.round(value * 100) / 100;

export function storedEssayAiResult(data: Data | undefined): AiGradingResult | null {
  const result = data?.result as AiGradingResult | undefined;
  return result && Array.isArray(result.questions) ? result : null;
}

/** Cùng bộ câu hỏi màn làm bài dùng: đề cũ chỉ lưu LaTeX gốc vẫn tách ra được câu tự luận. */
function aiQuestions(exam: Data): AiGradingQuestion[] {
  const all = resolveExamQuestions(exam);
  const maxPoints = essayQuestionPoints(all, Number(exam.scoringConfig?.part4TotalScore ?? 0));
  return all.flatMap((question, index) => question.type === "essay" ? [{
    id: question.id,
    number: index + 1,
    max: maxPoints.get(question.id) ?? 0,
    questionText: String(question.questionText ?? ""),
    answer: typeof question.correctAnswer === "string" ? question.correctAnswer : "",
    guidance: String(question.explanation ?? ""),
    rubric: Array.isArray(question.rubric) ? question.rubric : [],
  }] : []);
}

/** AI chấm nháp và lưu kết quả; không công bố điểm. Trả null nếu bài đang được chấm bởi lượt khác. */
export async function runEssayAiGrading(input: { submissionId: string; data: Data; exam: Data; requestedBy: string }): Promise<AiGradingResult | null> {
  if (!aiGradingConfigured()) throw new AiGradingError("AI_NOT_CONFIGURED");
  const files = essayFiles(input.data);
  if (files.length === 0) throw new EssayGradingError("NO_FILES");
  const questions = aiQuestions(input.exam);
  if (questions.length === 0) throw new EssayGradingError("NO_ESSAY_QUESTIONS");

  const ref = adminDb.collection(ESSAY_AI_COLLECTION).doc(input.submissionId);
  const runId = randomUUID();
  const locked = await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (Date.now() - (millis(snapshot.data()?.runningSince) ?? 0) < RUNNING_LOCK_MS) return false;
    transaction.set(ref, { submissionId: input.submissionId, examId: input.data.examId, runningSince: FieldValue.serverTimestamp(), runId, requestedBy: input.requestedBy }, { merge: true });
    return true;
  });
  if (!locked) return null;

  // Giáo viên reset bài trong lúc AI đang đọc thì bản ghi này đã bị xoá: không ghi kết quả cũ trở lại.
  const finish = (update: Data) => adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.runId !== runId) return false;
    transaction.set(ref, { ...update, runningSince: FieldValue.delete(), runId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return true;
  });
  try {
    const result = await gradeEssayWithAI({ questions, files });
    if (!await finish({ result })) throw new EssayGradingError("SUBMISSION_CHANGED");
    return result;
  } catch (error) {
    await finish({}).catch(() => undefined);
    throw error;
  }
}

/** Điểm Phần IV và tổng điểm sau khi cộng phần chấm tự động. */
export function essayTotals(data: Data, essayScores: Record<string, number>): { p4: number; total: number } {
  const scores = (data.scores ?? {}) as Record<string, unknown>;
  const p4 = round(Object.values(essayScores).reduce((sum, value) => sum + value, 0));
  return { p4, total: round(Number(scores.p1 ?? 0) + Number(scores.p2 ?? 0) + Number(scores.p3 ?? 0) + p4) };
}

/** Các trường ghi vào bài nộp khi công bố điểm (học sinh thấy được). */
export function publishedGradeUpdate(data: Data, grading: Data, totals: { p4: number; total: number }): Data {
  return {
    grading,
    gradingStatus: "graded",
    "scores.p4": totals.p4,
    "scores.total": totals.total,
    // Công bố rồi thì khóa việc thêm/xóa ảnh và bỏ lịch chấm tự động.
    ...(data.essay?.finalizedAt ? {} : { "essay.finalizedAt": FieldValue.serverTimestamp() }),
    autoGradeDueAt: FieldValue.delete(),
    autoGradeAttempts: FieldValue.delete(),
  };
}

/** Sau khi công bố: cập nhật bảng kết quả và báo học sinh (chuông, thông báo đẩy, email). */
export async function announceEssayGrade(input: { submissionId: string; data: Data; exam: Data; total: number; graderUid?: string; byAi?: boolean }): Promise<void> {
  const { submissionId, data, exam, total } = input;
  const studentUid = await submissionOwnerUid(data);
  if (!studentUid) return;
  if (!data.isTeacherPreview) {
    await recordGrade({ examId: String(data.examId), uid: studentUid, submissionId, total })
      .catch((error) => console.error("Record graded result failed:", error));
  }
  if (data.gradingStatus === "graded" || studentUid === input.graderUid) return;
  // Bài làm thử của giáo viên: chỉ báo ở chế độ tự động, để thầy cô thấy đúng những gì học sinh nhận.
  if (data.isTeacherPreview && !input.byAi) return;
  await notifyUsers([studentUid], {
    type: "exam_graded",
    title: `Đã chấm xong: ${String(exam.title ?? "Bài thi")}`,
    body: `Tổng điểm: ${String(total).replace(".", ",")}.${input.byAi ? " Bài do AI chấm theo thang điểm của giáo viên; giáo viên có thể điều chỉnh." : ""}`,
    url: `/student/review/${submissionId}`,
  }, { email: true }).catch((error) => console.error("Notify essay graded failed:", error));
}

// ── AI tự chấm và công bố ────────────────────────────────────────────────────

const CLEAR_SCHEDULE = { autoGradeDueAt: FieldValue.delete(), autoGradeAttempts: FieldValue.delete() };

async function holdForTeacher(submissionId: string, data: Data, exam: Data, reasons: HoldReason[]): Promise<void> {
  const ref = adminDb.collection("submissions").doc(submissionId);
  const held = await adminDb.runTransaction(async (transaction) => {
    const fresh = (await transaction.get(ref)).data();
    if (!fresh || fresh.gradingStatus !== "pending" || !fresh.autoGradeDueAt) return false;
    transaction.update(ref, CLEAR_SCHEDULE);
    transaction.set(adminDb.collection(ESSAY_AI_COLLECTION).doc(submissionId), { submissionId, examId: data.examId, autoHeld: { reasons, at: FieldValue.serverTimestamp() } }, { merge: true });
    return true;
  });
  if (!held) return;
  const teachers = await adminDb.collection("users").where("email", "==", String(exam.authorEmail ?? "")).limit(1).get();
  await notifyUsers(teachers.docs.map((item) => item.id), {
    type: "essay_review_needed",
    title: `Cần thầy cô chấm: ${String(data.studentName ?? "Học sinh")}`,
    body: `${String(exam.title ?? "Bài thi")}. ${reasons.map((reason) => HOLD_REASON_TEXT[reason]).join("; ")}.`,
    url: `/admin/grade/${String(data.examId)}?s=${submissionId}`,
  }).catch((error) => console.error("Notify held essay failed:", error));
}

/**
 * Chấm và công bố một bài đã hoàn tất. An toàn khi gọi nhiều lần: mỗi lượt phải
 * giành được lịch chấm, và chỉ công bố khi bài vẫn y nguyên, chưa ai chấm.
 */
export async function autoGradeEssay(submissionId: string, options: { force?: boolean } = {}): Promise<"published" | "held" | "retry" | "skipped"> {
  const ref = adminDb.collection("submissions").doc(submissionId);
  const claimed = await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data();
    const dueAt = millis(data?.autoGradeDueAt);
    if (!data || dueAt === null || data.status !== "COMPLETED" || data.gradingStatus !== "pending" || !data.essay?.finalizedAt) return null;
    if (!options.force && dueAt > Date.now()) return null;
    const attempt = Number(data.autoGradeAttempts ?? 0) + 1;
    transaction.update(ref, { autoGradeDueAt: Timestamp.fromMillis(Date.now() + RUNNING_LOCK_MS + 60_000), autoGradeAttempts: attempt });
    return { data, attempt };
  });
  if (!claimed) return "skipped";
  const { data, attempt } = claimed;

  const [examSnapshot, draft] = await Promise.all([
    adminDb.collection("exams").doc(String(data.examId)).get(),
    adminDb.collection(GRADING_DRAFTS_COLLECTION).doc(submissionId).get(),
  ]);
  const exam = examSnapshot.data();
  // Giáo viên đã tắt công tắc hoặc đang tự chấm dở bài này: nhường giáo viên.
  if (!exam || exam.aiAutoGrade !== true || !aiGradingConfigured() || draft.exists) {
    await ref.update(CLEAR_SCHEDULE);
    return "skipped";
  }
  if (essayFiles(data).length === 0) {
    await holdForTeacher(submissionId, data, exam, ["no_files"]);
    return "held";
  }
  // Các lượt trước bị ngắt giữa chừng (hết giờ hàm) không chạy tới nhánh báo lỗi: chặn chấm lại mãi.
  if (attempt > AUTO_MAX_ATTEMPTS) {
    await holdForTeacher(submissionId, data, exam, ["ai_failed"]);
    return "held";
  }

  let result: AiGradingResult | null;
  try {
    result = await runEssayAiGrading({ submissionId, data, exam, requestedBy: "auto" });
  } catch (error) {
    console.error("Auto essay grading failed:", error instanceof Error ? error.message : error);
    if (error instanceof EssayGradingError && error.code === "SUBMISSION_CHANGED") return "skipped";
    const permanent = error instanceof AiGradingError && error.code === "FILES_TOO_LARGE";
    if (!permanent && attempt < AUTO_MAX_ATTEMPTS) {
      await ref.update({ autoGradeDueAt: Timestamp.fromMillis(Date.now() + AUTO_RETRY_MS) }).catch(() => undefined);
      return "retry";
    }
    await holdForTeacher(submissionId, data, exam, [permanent ? "files_too_large" : "ai_failed"]);
    return "held";
  }
  if (!result) return "retry";

  const decision = decideEssayAutoPublish(result, aiQuestions(exam).map((question) => ({
    id: question.id, max: question.max,
    hasGuide: question.rubric.length > 0 || Boolean(question.answer.trim() || question.guidance.trim()),
  })));
  if (!decision.publish) {
    await holdForTeacher(submissionId, data, exam, decision.reasons);
    return "held";
  }

  const totals = essayTotals(data, decision.scores);
  const signature = (value: Data) => JSON.stringify([millis(value.essay?.finalizedAt), essayFiles(value).map((file) => file.key)]);
  const published = await adminDb.runTransaction(async (transaction) => {
    const [fresh, freshDraft] = await Promise.all([
      transaction.get(ref),
      transaction.get(adminDb.collection(GRADING_DRAFTS_COLLECTION).doc(submissionId)),
    ]);
    const current = fresh.data();
    if (!current || current.gradingStatus !== "pending" || freshDraft.exists || signature(current) !== signature(data)) return false;
    transaction.update(ref, publishedGradeUpdate(current, {
      essayScores: decision.scores,
      essayComments: decision.comments,
      generalComment: result.generalComment.trim().slice(0, 4000),
      gradedBy: "AI",
      byAi: true,
      gradedAt: FieldValue.serverTimestamp(),
    }, totals));
    return true;
  });
  if (!published) return "skipped";
  await announceEssayGrade({ submissionId, data, exam, total: totals.total, byAi: true });
  return "published";
}

/**
 * Nhặt các bài tới lịch: học sinh hết giờ mà không bấm "Hoàn tất", hoặc lượt
 * chấm trước bị lỗi. Chạy tuần tự vài bài để không vượt thời gian của hàm.
 */
export async function sweepAutoGrades(limit = 3): Promise<number> {
  const due = await adminDb.collection("submissions").where("autoGradeDueAt", "<=", Timestamp.now()).orderBy("autoGradeDueAt").limit(limit).get();
  for (const document of due.docs) {
    try {
      const data = document.data();
      if (!data.essay?.finalizedAt) {
        const closed = await adminDb.runTransaction(async (transaction) => {
          const fresh = (await transaction.get(document.ref)).data();
          if (!fresh || fresh.essay?.finalizedAt) return Boolean(fresh);
          const window = uploadWindow(fresh);
          if (fresh.status !== "COMPLETED" || fresh.gradingStatus !== "pending" || window.deadline === null) {
            transaction.update(document.ref, CLEAR_SCHEDULE);
            return false;
          }
          if (Date.now() < window.deadline + ESSAY_ATTACH_GRACE_MS) return false;
          transaction.update(document.ref, { "essay.finalizedAt": FieldValue.serverTimestamp() });
          return true;
        });
        if (!closed) continue;
        const exam = (await adminDb.collection("exams").doc(String(data.examId)).get()).data();
        if (exam) await answerReleaseState(String(data.examId), exam, data.isTeacherPreview === true).catch(() => undefined);
      }
      await autoGradeEssay(document.id);
    } catch (error) {
      console.error("Auto grade sweep failed:", error instanceof Error ? error.message : error);
    }
  }
  return due.size;
}

let lastSweep = 0;
/** Gọi từ các API hay được mở; mỗi máy chủ quét tối đa một lần mỗi phút, sau khi đã trả lời người dùng. */
export function sweepAutoGradesInBackground(): void {
  if (Date.now() - lastSweep < 60_000 || !aiGradingConfigured()) return;
  lastSweep = Date.now();
  after(() => sweepAutoGrades().then(() => undefined).catch((error) => console.error("Auto grade sweep failed:", error)));
}
