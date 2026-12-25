import "server-only";
import { FieldValue, Timestamp, type DocumentData, type DocumentReference } from "firebase-admin/firestore";
import { parseExamDateTime } from "@/lib/examAccess";
import { resolveExamQuestions } from "@/lib/examAnswerKey";
import { recordSubmission } from "@/lib/examResults";
import { ESSAY_ATTACH_GRACE_MS, autoGradeSchedule, essayFiles, millis } from "@/lib/essaySubmission";
import { adminDb } from "@/lib/firebaseAdmin";
import { ATTEMPT_GRACE_MS, attemptDeadline, essayWindowEnd, hasAnyAnswer, isLateAttempt, type AttemptLimits } from "@/utils/attemptDeadline";
import { hasEssayPart } from "@/utils/examStructure";
import { normalizeAnswer } from "@/utils/examTypes";
import type { ParsedQuestion } from "@/utils/latexParser";

type AnswerMap = Record<string, unknown>;

export function asRecord(value: unknown): AnswerMap {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as AnswerMap
    : {};
}

export function finiteNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function attemptLimits(exam: DocumentData): AttemptLimits {
  return { durationMinutes: finiteNumber(exam.duration, 90), closesAtMillis: parseExamDateTime(exam.endTime)?.getTime() ?? null };
}

/** Hạn nộp của lượt làm; null khi bài cũ không lưu giờ bắt đầu. */
export function submissionDeadline(exam: DocumentData, submission: DocumentData): number | null {
  const startedAt = millis(submission.examStartTime);
  return startedAt === null ? null : attemptDeadline(attemptLimits(exam), startedAt);
}

/** Chấm Phần I–III. Ném SyntaxError khi answersJson hỏng. */
export function gradeAnswers(exam: DocumentData, answersJson: string, questions: ParsedQuestion[] = resolveExamQuestions(exam)) {
    const parsedAnswers = asRecord(JSON.parse(answersJson));
    const p1Ans = asRecord(parsedAnswers.p1Ans);
    const p2Ans = asRecord(parsedAnswers.p2Ans);
    const p3Ans = asRecord(parsedAnswers.p3Ans);
    const p1Questions = questions.filter((question) => question?.type === "multiple_choice");
    const p2Questions = questions.filter((question) => question?.type === "true_false");
    const p3Questions = questions.filter((question) => question?.type === "short_answer");

    const p1Results = p1Questions.map((question) => (
      finiteNumber(p1Ans[String(question.id)], Number.NaN) === finiteNumber(question.correctAnswer, Number.NaN)
    ));
    const part1TotalScore = finiteNumber(exam.scoringConfig?.part1TotalScore, 3);
    const p1 = p1Questions.length > 0
      ? p1Results.filter(Boolean).length * part1TotalScore / p1Questions.length
      : 0;

    const p2Results = p2Questions.map((question) => {
      const correct = Array.isArray(question.correctAnswer) ? question.correctAnswer as unknown[] : [];
      const storedAnswer = p2Ans[String(question.id)];
      const student = Array.isArray(storedAnswer) ? storedAnswer as unknown[] : [];
      return correct.filter((answer: unknown, index: number) => answer === student[index]).length;
    });
    const p2Table = [0, 0.1, 0.25, 0.5, 1];
    const p2 = p2Results.reduce((sum, matches) => sum + (p2Table[matches] ?? 0), 0);

    const p3Results = p3Questions.map((question) => {
      const studentAnswer = normalizeAnswer(p3Ans[String(question.id)]);
      return studentAnswer.length > 0 && studentAnswer === normalizeAnswer(question.correctAnswer);
    });
    const part3TotalScore = finiteNumber(exam.scoringConfig?.part3TotalScore, 3);
    const p3 = p3Questions.length > 0
      ? p3Results.filter(Boolean).length * part3TotalScore / p3Questions.length
      : 0;
    const rounded = (value: number) => Math.round(value * 100) / 100;
    // Đề có tự luận: Phần IV chờ giáo viên chấm, tổng tạm tính chỉ gồm Phần I–III.
    const essayExam = hasEssayPart(exam.structure) && questions.some((question) => question?.type === "essay");
    const scores = {
      p1: rounded(p1),
      p2: rounded(p2),
      p3: rounded(p3),
      ...(essayExam ? { p4: null } : {}),
      total: rounded(p1 + p2 + p3),
      part1: { correct: p1Results.filter(Boolean).length, total: p1Questions.length, score: rounded(p1) },
      part2: {
        details: p2Results.map((matches, index) => ({
          match: matches,
          maxMatch: Array.isArray(p2Questions[index]?.correctAnswer) ? p2Questions[index].correctAnswer.length : 4,
          score: p2Table[matches] ?? 0,
        })),
        totalScore: rounded(p2),
      },
      part3: { correct: p3Results.filter(Boolean).length, total: p3Questions.length, score: rounded(p3) },
    };

    return {
      essayExam,
      scores,
      fields: {
        part1Results: p1Results,
        part2Results: p2Results,
        part3Results: p3Results,
        scores,
        answersJson: JSON.stringify({ p1Ans, p2Ans, p3Ans }),
      },
    };
}

/** Các trường mở khung nộp ảnh tự luận sau khi khóa Phần I–III. */
export function essayStageFields(exam: DocumentData, uploadDeadline: Timestamp): DocumentData {
  return { gradingStatus: "pending", essay: { uploadDeadline }, ...autoGradeSchedule(exam, uploadDeadline.toMillis() + ESSAY_ATTACH_GRACE_MS) };
}

/** Mốc máy chủ nộp thay nếu học sinh không quay lại. */
export function autoSubmitAt(exam: DocumentData, startedAtMillis: number): Timestamp {
  return Timestamp.fromMillis(attemptDeadline(attemptLimits(exam), startedAtMillis) + ATTEMPT_GRACE_MS);
}

/**
 * Nộp thay một lượt đã quá hạn bằng đáp án lưu gần nhất. Lượt chưa làm câu nào
 * thì để nguyên, không ghi điểm 0. Trả về true khi đã nộp.
 */
export async function autoSubmitAttempt(ref: DocumentReference, exam: DocumentData): Promise<boolean> {
  const now = Date.now();
  const saved = await adminDb.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data();
    if (!data || data.status !== "IN_PROGRESS" || data.isTeacherPreview === true || !data.uid) return null;
    const deadline = submissionDeadline(exam, data);
    if (deadline === null) return null;
    if (!isLateAttempt(deadline, now)) {
      // Giáo viên vừa gia hạn hoặc tăng thời lượng: dời mốc.
      transaction.update(ref, { autoSubmitAt: autoSubmitAt(exam, millis(data.examStartTime)!) });
      return null;
    }
    if (!hasAnyAnswer(data.answersJson) && essayFiles(data).length === 0) {
      transaction.update(ref, { autoSubmitAt: FieldValue.delete() });
      return null;
    }
    const graded = gradeAnswers(exam, typeof data.answersJson === "string" ? data.answersJson : "{}");
    transaction.set(ref, {
      ...graded.fields,
      status: "COMPLETED",
      submittedAt: FieldValue.serverTimestamp(),
      autoSubmitted: true,
      autoSubmitAt: FieldValue.delete(),
      ...(graded.essayExam ? essayStageFields(exam, Timestamp.fromMillis(essayWindowEnd(deadline, now))) : {}),
    }, { merge: true });
    return { data, total: graded.essayExam ? null : graded.scores.total };
  });
  if (!saved) return false;
  await recordSubmission({
    examId: String(saved.data.examId), uid: String(saved.data.uid), email: String(saved.data.studentEmail ?? ""),
    name: String(saved.data.studentName ?? "Học sinh"), submissionId: ref.id, total: saved.total,
  }).catch((error) => console.error("Record exam result failed:", error));
  return true;
}

/** Quét các lượt bỏ dở đã quá hạn (chạy trong cron). */
export async function sweepExpiredAttempts(limit = 100): Promise<number> {
  const snapshot = await adminDb.collection("submissions").where("autoSubmitAt", "<=", Timestamp.now()).limit(limit).get();
  const exams = new Map<string, DocumentData | undefined>();
  let count = 0;
  for (const document of snapshot.docs) {
    const examId = String(document.data().examId ?? "");
    if (!exams.has(examId)) exams.set(examId, (await adminDb.collection("exams").doc(examId).get()).data());
    const exam = exams.get(examId);
    if (!exam) { await document.ref.update({ autoSubmitAt: FieldValue.delete() }); continue; }
    if (await autoSubmitAttempt(document.ref, exam).catch((error) => { console.error("Auto submit failed:", document.id, error); return false; })) count += 1;
  }
  return count;
}
