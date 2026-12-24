import "server-only";
/**
 * Chấm điểm Bài tập lớp. Điểm nháp, điểm đã công bố và kết quả AI đều nằm trong
 * `class_assignment_submissions/{assignmentId_studentId}`; collection này client
 * không đọc trực tiếp được nên API quyết định học sinh thấy gì (chỉ điểm đã công bố).
 * Nét chấm trên trang lưu riêng ở `class_assignment_annotations` để tài liệu bài nộp không phình to.
 */
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { AiGradingError, aiGradingConfigured, gradeAssignmentWithAI } from "@/lib/aiGrading";
import { notifyUsers } from "@/lib/notifications";
import type { AiAssignmentResult } from "@/utils/aiGradingTypes";
import { decideAssignmentAutoPublish, type HoldReason } from "@/utils/autoGradeDecision";

export const ASSIGNMENT_DEFAULT_MAX_SCORE = 10;
export const ASSIGNMENT_ANNOTATIONS = "class_assignment_annotations";
export const PUBLISHED_ASSIGNMENT_ANNOTATIONS = "class_assignment_published_annotations";
const AI_LOCK_MS = 5 * 60 * 1000;
const SUBMISSION_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "webp"];

export interface AssignmentStoredFile { key: string; name: string; contentType: string; size: number }

export function assignmentMaxScore(assignment: FirebaseFirestore.DocumentData): number {
  const value = Number(assignment.maxScore);
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : ASSIGNMENT_DEFAULT_MAX_SCORE;
}

export function submissionId(assignmentId: string, studentId: string): string {
  return `${assignmentId}_${studentId}`;
}

function isAssignmentFileKey(key: string): boolean {
  return key.startsWith("class-assignment-files/") || key.startsWith("learning-materials/");
}

export function submissionFiles(data: FirebaseFirestore.DocumentData | undefined): AssignmentStoredFile[] {
  const files = Array.isArray(data?.files) ? data!.files as Array<Partial<AssignmentStoredFile>> : [];
  return files.flatMap((file) => {
    const extension = String(file?.name ?? "").split(".").pop()?.toLowerCase() ?? "";
    return typeof file?.key === "string" && isAssignmentFileKey(file.key) && SUBMISSION_EXTENSIONS.includes(extension)
      ? [{ key: file.key, name: String(file.name), contentType: String(file.contentType ?? ""), size: Number(file.size ?? 0) }]
      : [];
  });
}

export function storedAiResult(data: FirebaseFirestore.DocumentData | undefined): AiAssignmentResult | null {
  const result = data?.aiGrading as AiAssignmentResult | undefined;
  return result && typeof result.score === "number" && Array.isArray(result.items) ? result : null;
}

/**
 * AI chấm nháp một bài nộp và lưu kết quả vào chính bài nộp đó. Không công bố
 * điểm: giáo viên duyệt ở màn chấm. Trả null nếu bài đang được chấm bởi lượt khác.
 */
export async function runAssignmentAiGrading(input: { classId: string; assignmentId: string; studentId: string; requestedBy: string }): Promise<AiAssignmentResult | null> {
  if (!aiGradingConfigured()) throw new AiGradingError("AI_NOT_CONFIGURED");
  const ref = adminDb.collection("class_assignment_submissions").doc(submissionId(input.assignmentId, input.studentId));
  const assignmentSnapshot = await adminDb.collection("class_assignments").doc(input.assignmentId).get();
  const assignment = assignmentSnapshot.data() ?? {};
  if (!assignmentSnapshot.exists || assignment.classId !== input.classId) throw new Error("ASSIGNMENT_NOT_FOUND");

  const runId = randomUUID();
  const locked = await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || snapshot.data()?.classId !== input.classId) throw new Error("SUBMISSION_NOT_FOUND");
    const since = (snapshot.data()?.aiRunningSince as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    if (Date.now() - since < AI_LOCK_MS) return null;
    transaction.update(ref, { aiRunningSince: FieldValue.serverTimestamp(), aiRequestedBy: input.requestedBy, aiRunId: runId });
    return snapshot.data() ?? {};
  });
  if (!locked) return null;

  try {
    const files = submissionFiles(locked);
    if (files.length === 0) throw new Error("NO_FILES");
    const submittedAt = (locked.submittedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const attachmentKey = typeof assignment.attachment?.key === "string" && isAssignmentFileKey(assignment.attachment.key) ? assignment.attachment.key as string : null;
    const result = await gradeAssignmentWithAI({
      title: String(assignment.title ?? "Bài tập"),
      description: String(assignment.description ?? ""),
      guide: String(assignment.gradingGuide ?? ""),
      maxScore: assignmentMaxScore(assignment),
      promptKey: attachmentKey,
      files,
    });
    // Học sinh nộp lại trong lúc AI đang chấm: bỏ kết quả của bản cũ.
    const saved = await adminDb.runTransaction(async (transaction) => {
      const fresh = await transaction.get(ref);
      const freshSubmittedAt = (fresh.data()?.submittedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      if (fresh.data()?.aiRunId !== runId) return false;
      transaction.update(ref, { aiRunningSince: FieldValue.delete(), aiRunId: FieldValue.delete(), ...(freshSubmittedAt === submittedAt ? { aiGrading: result } : {}) });
      return freshSubmittedAt === submittedAt;
    });
    if (!saved) throw new Error("SUBMISSION_CHANGED");
    return result;
  } catch (error) {
    await adminDb.runTransaction(async (transaction) => {
      const fresh = await transaction.get(ref);
      if (fresh.data()?.aiRunId === runId) transaction.update(ref, { aiRunningSince: FieldValue.delete(), aiRunId: FieldValue.delete() });
    }).catch(() => undefined);
    throw error;
  }
}

/** Báo điểm bài tập cho học sinh: chuông, thông báo đẩy và email. */
export async function announceAssignmentGrade(input: { classId: string; assignmentId: string; studentId: string; assignment: FirebaseFirestore.DocumentData; score: number; byAi?: boolean }): Promise<void> {
  const fmt = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");
  await notifyUsers([input.studentId], {
    type: "assignment_graded",
    title: `Bài tập đã được chấm: ${String(input.assignment.title ?? "Bài tập")}`,
    body: `Điểm: ${fmt(input.score)}/${fmt(assignmentMaxScore(input.assignment))}.${input.byAi ? " Bài do AI chấm theo hướng dẫn của giáo viên; giáo viên có thể điều chỉnh." : ""}`,
    url: `/student/classes/${input.classId}/assignments/${input.assignmentId}`,
    classId: input.classId,
  }, { email: true }).catch((error) => console.error("Notify graded assignment failed:", error));
}

/**
 * Công bố điểm AI vừa chấm nếu đủ tin cậy. Trả lý do giữ lại khi cần giáo viên,
 * null khi đã công bố. Không đụng vào bài giáo viên đã chấm, đang chấm hoặc bài vừa nộp lại.
 */
export async function autoPublishAssignment(input: { classId: string; assignmentId: string; studentId: string; result: AiAssignmentResult }): Promise<HoldReason[] | null> {
  const assignment = (await adminDb.collection("class_assignments").doc(input.assignmentId).get()).data() ?? {};
  const decision = decideAssignmentAutoPublish(input.result, assignmentMaxScore(assignment));
  if (!decision.publish) return decision.reasons;
  const ref = adminDb.collection("class_assignment_submissions").doc(submissionId(input.assignmentId, input.studentId));
  const published = await adminDb.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data();
    // aiGrading bị xoá khi học sinh nộp lại, nên khớp mốc chấm nghĩa là vẫn đúng bài này.
    if (!data || data.gradingStatus === "graded" || data.gradeDraft || storedAiResult(data)?.gradedAtMillis !== input.result.gradedAtMillis) return false;
    transaction.update(ref, {
      grade: { score: decision.score, comment: input.result.comment.trim().slice(0, 4000), gradedBy: "AI", byAi: true, gradedAt: FieldValue.serverTimestamp() },
      gradingStatus: "graded",
    });
    return true;
  });
  if (published) await announceAssignmentGrade({ ...input, assignment, score: decision.score, byAi: true });
  return published ? null : [];
}
