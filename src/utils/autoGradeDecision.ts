import type { AiAssignmentResult, AiGradingResult } from "@/utils/aiGradingTypes";

/** Vì sao bài không được AI tự công bố mà chuyển cho giáo viên. */
export type HoldReason =
  | "unreadable" | "low_confidence" | "missing_question" | "invalid_score" | "no_guide"
  | "no_files" | "files_too_large" | "ai_failed";

export const HOLD_REASON_TEXT: Record<HoldReason, string> = {
  unreadable: "AI không đọc được một phần bài làm",
  low_confidence: "AI không chắc về điểm",
  missing_question: "AI chấm thiếu câu",
  invalid_score: "AI trả điểm không hợp lệ",
  no_guide: "Có câu chưa ghi đáp số hoặc hướng dẫn chấm",
  no_files: "Học sinh không nộp trang nào",
  files_too_large: "Bài làm quá nặng để gửi cho AI",
  ai_failed: "Dịch vụ AI đang lỗi",
};

export interface AutoGradeQuestion {
  id: number;
  max: number;
  /** Có đáp số, hướng dẫn chấm hoặc thang chấm để AI dựa vào. */
  hasGuide: boolean;
}

export type EssayAutoDecision =
  | { publish: true; scores: Record<string, number>; comments: Record<string, string> }
  | { publish: false; reasons: HoldReason[] };

const validScore = (score: number, max: number) => Number.isFinite(score) && score >= 0 && score <= max + 1e-9;

/** Chỉ công bố khi mọi câu đều đọc được, có căn cứ chấm và AI không báo "chưa chắc". */
export function decideEssayAutoPublish(result: AiGradingResult, questions: AutoGradeQuestion[]): EssayAutoDecision {
  const reasons = new Set<HoldReason>();
  const scores: Record<string, number> = {};
  const comments: Record<string, string> = {};
  if (questions.length === 0) reasons.add("missing_question");
  for (const question of questions) {
    if (!question.hasGuide) reasons.add("no_guide");
    const graded = result.questions.find((item) => item.questionId === question.id);
    if (!graded) { reasons.add("missing_question"); continue; }
    if (graded.unreadable) reasons.add("unreadable");
    else if (graded.confidence === "low") reasons.add("low_confidence");
    if (!validScore(graded.score, question.max)) reasons.add("invalid_score");
    scores[String(question.id)] = Math.round(graded.score * 100) / 100;
    if (graded.comment.trim()) comments[String(question.id)] = graded.comment.trim().slice(0, 2000);
  }
  return reasons.size > 0 ? { publish: false, reasons: [...reasons] } : { publish: true, scores, comments };
}

export function decideAssignmentAutoPublish(result: AiAssignmentResult, max: number): { publish: true; score: number } | { publish: false; reasons: HoldReason[] } {
  const reasons: HoldReason[] = [];
  if (result.unreadable) reasons.push("unreadable");
  else if (result.confidence === "low") reasons.push("low_confidence");
  if (!validScore(result.score, max)) reasons.push("invalid_score");
  return reasons.length > 0 ? { publish: false, reasons } : { publish: true, score: Math.round(result.score * 100) / 100 };
}
