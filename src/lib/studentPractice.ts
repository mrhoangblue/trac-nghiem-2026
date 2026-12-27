import "server-only";
import { resolveExamQuestions } from "@/lib/examAnswerKey";
import { answerReleaseState } from "@/lib/examAnswerRelease";
import { loadStudentResults } from "@/lib/examResults";
import { adminDb } from "@/lib/firebaseAdmin";
import type { AuthContextData } from "@/lib/verifyAuth";
import { resultDocumentId } from "@/utils/examResultSummary";
import { practiceCandidates, type PracticeCandidate } from "@/utils/practice";

/** Chỉ lấy câu sai ở các đề gần đây: câu mới sai thì đáng luyện hơn, và không phải đọc cả năm bài nộp. */
const RECENT_EXAMS = 10;

type Snapshot = FirebaseFirestore.DocumentSnapshot;

/** Câu sai của một bài nộp. Rỗng khi bài không phải của em, chưa chấm xong, hoặc đề chưa công bố đáp án. */
async function mistakes(user: AuthContextData, submission: Snapshot, exam: Snapshot): Promise<Array<PracticeCandidate & { examTitle: string }>> {
  const data = submission.data();
  const examData = exam.data();
  if (!data || !examData || examData.moderation?.hidden === true) return [];
  if ((data.uid && data.uid !== user.uid) || String(data.studentEmail ?? "").toLowerCase() !== user.email.toLowerCase()) return [];
  if (data.status !== "COMPLETED" || data.gradingStatus === "pending" || data.examId !== exam.id) return [];
  if (!(await answerReleaseState(exam.id, examData, false)).released) return [];
  const examTitle = String(data.examTitle ?? examData.title ?? "Đề đã làm");
  return practiceCandidates(exam.id, resolveExamQuestions(examData), String(data.answersJson ?? "{}")).map((item) => ({ ...item, examTitle }));
}

export async function loadMistakes(user: AuthContextData) {
  const results = [...(await loadStudentResults(user.uid, user.email)).values()]
    .filter((item) => item.latestSubmissionId && item.latestTotal !== null)
    .sort((a, b) => b.latestSubmittedAtMillis - a.latestSubmittedAtMillis).slice(0, RECENT_EXAMS);
  if (results.length === 0) return [];
  const [submissions, exams] = await Promise.all([
    adminDb.getAll(...results.map((item) => adminDb.collection("submissions").doc(item.latestSubmissionId))),
    adminDb.getAll(...results.map((item) => adminDb.collection("exams").doc(item.examId))),
  ]);
  return (await Promise.all(submissions.map((submission, index) => mistakes(user, submission, exams[index])))).flat();
}

/** Một câu sai cụ thể, lấy từ bài nộp gần nhất của em ở đề đó. */
export async function loadMistake(user: AuthContextData, examId: string, questionId: number) {
  const [result, exam] = await Promise.all([
    adminDb.collection("exam_results").doc(resultDocumentId(examId, user.uid)).get(),
    adminDb.collection("exams").doc(examId).get(),
  ]);
  const submissionId = result.data()?.latestSubmissionId;
  if (typeof submissionId !== "string" || !submissionId) return null;
  const submission = await adminDb.collection("submissions").doc(submissionId).get();
  return (await mistakes(user, submission, exam)).find((item) => item.question.id === questionId) ?? null;
}
