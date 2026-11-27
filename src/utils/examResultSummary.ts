/** Tóm tắt kết quả một học sinh ở một đề (tài liệu `exam_results/{examId}_{uid}`). */
export interface ExamResultSummary {
  examId: string;
  uid: string;
  studentEmail: string;
  studentName: string;
  latestSubmissionId: string;
  latestSubmittedAtMillis: number;
  /** Điểm lần nộp gần nhất; null khi còn chờ chấm tự luận. */
  latestTotal: number | null;
  /** Điểm cao nhất trong các bài đã công bố; null khi chưa có bài nào. */
  bestTotal: number | null;
  attempts: number;
}

export interface SubmissionLike {
  id: string;
  examId?: unknown;
  status?: unknown;
  isTeacherPreview?: unknown;
  gradingStatus?: unknown;
  studentEmail?: unknown;
  studentName?: unknown;
  scores?: { total?: unknown };
  submittedAtMillis: number;
}

export const resultDocumentId = (examId: string, uid: string) => `${examId}_${uid}`;

function publishedTotal(submission: SubmissionLike): number | null {
  const total = submission.scores?.total;
  return submission.gradingStatus !== "pending" && typeof total === "number" && Number.isFinite(total) ? total : null;
}

/** Gộp danh sách bài nộp của MỘT học sinh thành tóm tắt theo đề. Bỏ bài chưa nộp xong và bài thử của giáo viên. */
export function summarizeSubmissions(uid: string, submissions: SubmissionLike[]): ExamResultSummary[] {
  const byExam = new Map<string, ExamResultSummary>();
  for (const submission of submissions) {
    if (submission.status !== "COMPLETED" || submission.isTeacherPreview === true || typeof submission.examId !== "string") continue;
    const total = publishedTotal(submission);
    const previous = byExam.get(submission.examId);
    const base: ExamResultSummary = previous ?? {
      examId: submission.examId, uid,
      studentEmail: String(submission.studentEmail ?? ""), studentName: String(submission.studentName ?? ""),
      latestSubmissionId: submission.id, latestSubmittedAtMillis: submission.submittedAtMillis,
      latestTotal: total, bestTotal: null, attempts: 0,
    };
    const isLatest = !previous || submission.submittedAtMillis >= previous.latestSubmittedAtMillis;
    byExam.set(submission.examId, {
      ...base,
      ...(isLatest ? { latestSubmissionId: submission.id, latestSubmittedAtMillis: submission.submittedAtMillis, latestTotal: total } : {}),
      bestTotal: total !== null && (base.bestTotal === null || total > base.bestTotal) ? total : base.bestTotal,
      attempts: base.attempts + 1,
    });
  }
  return [...byExam.values()];
}
