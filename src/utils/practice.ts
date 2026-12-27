import { normalizeAnswer } from "@/utils/examTypes";
import type { ParsedQuestion } from "@/utils/latexParser";
import { questionStatus } from "@/utils/reviewStatus";
import { vnDay, vnDayStart } from "@/utils/vnTime";

/** 0: chưa làm đúng; 1: đúng một lần, chờ hỏi lại; 2: đã chắc. */
export interface PracticeState { stage: 0 | 1 | 2; dueAt: number }
export interface PracticeCandidate { key: string; examId: string; question: ParsedQuestion; blank: boolean }
export type PracticeAnswer = number | string | Array<boolean | null> | null;

export const PRACTICE_SET = 5;
export const practiceKey = (examId: string, questionId: number) => `${examId}:${questionId}`;

/** Chỉ hỏi lại câu máy chấm được và đã có đáp án chắc chắn. */
function usable(question: ParsedQuestion): boolean {
  if (question.requiresAnswerReview) return false;
  if (question.type === "multiple_choice") return typeof question.correctAnswer === "number" && Boolean(question.options?.length);
  if (question.type === "true_false") return Array.isArray(question.correctAnswer) && question.correctAnswer.length > 0;
  return question.type === "short_answer" && normalizeAnswer(question.correctAnswer) !== "";
}

/** Câu sai và câu bỏ trống trong một bài đã nộp. */
export function practiceCandidates(examId: string, questions: ParsedQuestion[], answersJson: string): PracticeCandidate[] {
  let answers: { p1Ans?: Record<number, number>; p2Ans?: Record<number, (boolean | null)[]>; p3Ans?: Record<number, string> };
  try { answers = JSON.parse(answersJson) ?? {}; } catch { return []; }
  return questions.filter(usable).flatMap((question) => {
    const status = questionStatus(question, answers.p1Ans ?? {}, answers.p2Ans ?? {}, answers.p3Ans ?? {});
    return status === "wrong" || status === "blank" ? [{ key: practiceKey(examId, question.id), examId, question, blank: status === "blank" }] : [];
  });
}

export function checkPractice(question: ParsedQuestion, answer: PracticeAnswer): boolean {
  if (question.type === "multiple_choice") return typeof answer === "number" && answer === question.correctAnswer;
  if (question.type === "true_false") return Array.isArray(answer) && Array.isArray(question.correctAnswer) && question.correctAnswer.every((value, index) => value === answer[index]);
  const given = typeof answer === "string" ? normalizeAnswer(answer) : "";
  return given !== "" && given === normalizeAnswer(question.correctAnswer);
}

/** Đúng: hai ngày sau hỏi lại, đúng lần nữa là chắc. Sai: đã xem lời giải nên để mai mới gặp lại. */
export function nextPractice(state: PracticeState | undefined, correct: boolean, now: number): PracticeState {
  const inDays = (days: number) => vnDayStart(vnDay(now) + days);
  if (!correct) return { stage: 0, dueAt: inDays(1) };
  return state?.stage === 1 ? { stage: 2, dueAt: 0 } : { stage: 1, dueAt: inDays(2) };
}

export const practiceReady = (state: PracticeState | undefined, now: number) => !state || (state.stage !== 2 && state.dueAt <= now);

/** Câu tới hạn hỏi lại trước, rồi câu làm sai, sau cùng là câu bỏ trống. */
export function practiceQueue<T extends { key: string; blank: boolean }>(items: T[], states: Record<string, PracticeState>, now: number): T[] {
  const rank = (item: T) => (states[item.key]?.stage === 1 ? 0 : item.blank ? 2 : 1);
  return items.filter((item) => practiceReady(states[item.key], now)).sort((a, b) => rank(a) - rank(b));
}
