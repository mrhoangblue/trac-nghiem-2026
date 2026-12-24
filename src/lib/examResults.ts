import "server-only";
/**
 * Bảng tóm tắt kết quả theo học sinh–đề (`exam_results`), do máy chủ ghi khi nộp bài và khi chấm xong.
 * Nhờ đó mở lớp hay kiểm tra điểm sàn không phải đọc toàn bộ bài nộp (mỗi bài nặng vì có nhật ký làm bài).
 * Học sinh có bài nộp từ trước khi có bảng này được dựng bảng một lần (`exam_result_state/{uid}`).
 */
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { resultDocumentId, summarizeSubmissions, type ExamResultSummary } from "@/utils/examResultSummary";

const COLLECTION = "exam_results";
const STATE = "exam_result_state";

function toSummary(data: FirebaseFirestore.DocumentData): ExamResultSummary {
  return {
    examId: String(data.examId), uid: String(data.uid), studentEmail: String(data.studentEmail ?? ""), studentName: String(data.studentName ?? ""),
    latestSubmissionId: String(data.latestSubmissionId ?? ""),
    latestSubmittedAtMillis: typeof data.latestSubmittedAtMillis === "number" ? data.latestSubmittedAtMillis : 0,
    latestTotal: typeof data.latestTotal === "number" ? data.latestTotal : null,
    bestTotal: typeof data.bestTotal === "number" ? data.bestTotal : null,
    attempts: typeof data.attempts === "number" ? data.attempts : 0,
  };
}

/** uid của chủ bài nộp; bài cũ chưa lưu uid thì tìm theo email. */
export async function submissionOwnerUid(data: FirebaseFirestore.DocumentData): Promise<string> {
  if (typeof data.uid === "string" && data.uid) return data.uid;
  const email = typeof data.studentEmail === "string" ? data.studentEmail : "";
  if (!email) return "";
  const users = await adminDb.collection("users").where("email", "==", email).limit(1).get();
  return users.docs[0]?.id ?? "";
}

/** Recompute from committed submissions so retries and downward regrades stay correct.
 * Reading the source query and summary in one transaction also serializes backfill with live updates.
 */
async function refreshResult(examId: string, uid: string, email: string): Promise<void> {
  if (!email) return;
  const ref = adminDb.collection(COLLECTION).doc(resultDocumentId(examId, uid));
  const query = adminDb.collection("submissions").where("studentEmail", "==", email).where("examId", "==", examId);
  await adminDb.runTransaction(async (transaction) => {
    await transaction.get(ref);
    const snapshot = await transaction.get(query);
    const [summary] = summarizeSubmissions(uid, snapshot.docs.filter((document) => !document.data().uid || document.data().uid === uid).map((document) => {
      const data = document.data();
      return { ...data, id: document.id, submittedAtMillis: data.submittedAt instanceof Timestamp ? data.submittedAt.toMillis() : 0 };
    }));
    if (summary) transaction.set(ref, { ...summary, updatedAt: FieldValue.serverTimestamp() });
    else transaction.delete(ref);
  });
}

export async function recordSubmission(input: {
  examId: string; uid: string; email: string; name: string; submissionId: string; total: number | null;
}): Promise<void> {
  await refreshResult(input.examId, input.uid, input.email);
}

/** Tính lại kết quả của chủ bài nộp sau khi giáo viên reset (xoá lượt hoặc mở lại tự luận). */
export async function refreshResultForSubmission(examId: string, data: FirebaseFirestore.DocumentData): Promise<void> {
  const uid = await submissionOwnerUid(data);
  if (uid) await refreshResult(examId, uid, String(data.studentEmail ?? ""));
}

export async function recordGrade(input: { examId: string; uid: string; submissionId: string; total: number }): Promise<void> {
  const submission = await adminDb.collection("submissions").doc(input.submissionId).get();
  await refreshResult(input.examId, input.uid, String(submission.data()?.studentEmail ?? ""));
}

/** Dựng bảng tóm tắt lần đầu; trả về true nếu vừa dựng (kết quả đọc song song trước đó đã cũ). */
async function backfill(uid: string, email: string): Promise<boolean> {
  const state = adminDb.collection(STATE).doc(uid);
  if ((await state.get()).exists) return false;
  if (email) {
    const snapshot = await adminDb.collection("submissions").where("studentEmail", "==", email).get();
    const summaries = summarizeSubmissions(uid, snapshot.docs.map((document) => {
      const data = document.data();
      return { id: document.id, ...data, submittedAtMillis: data.submittedAt instanceof Timestamp ? data.submittedAt.toMillis() : 0 };
    }));
    for (const summary of summaries) await refreshResult(summary.examId, uid, email);
  }
  await state.set({ backfilledAt: FieldValue.serverTimestamp() });
  return true;
}

/** Tóm tắt kết quả của một học sinh ở mọi đề, theo examId. */
export async function loadStudentResults(uid: string, email: string): Promise<Map<string, ExamResultSummary>> {
  const query = adminDb.collection(COLLECTION).where("uid", "==", uid);
  const [rebuilt, current] = await Promise.all([backfill(uid, email), query.get()]);
  const snapshot = rebuilt ? await query.get() : current;
  return new Map(snapshot.docs.map((document) => [String(document.data().examId), toSummary(document.data())]));
}

/** Tóm tắt kết quả của nhiều học sinh ở một đề (sổ điểm). */
export async function loadExamResults(examId: string): Promise<ExamResultSummary[]> {
  const snapshot = await adminDb.collection(COLLECTION).where("examId", "==", examId).get();
  return snapshot.docs.map((document) => toSummary(document.data()));
}
