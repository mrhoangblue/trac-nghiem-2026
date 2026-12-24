import { essayQuestionPoints } from "@/utils/examStructure";
import { rubricTotal } from "@/utils/essayRubric";
import type { ParsedQuestion } from "@/utils/latexParser";
import { hasLatexErrors, lintQuestion } from "@/utils/latexLint";

export interface ReviewTypeMeta { label: string; short: string }

/** Nhãn từng loại câu ở trang kiểm duyệt. Thêm loại câu mới thì phải thêm ở đây. */
export const REVIEW_TYPE_META: Record<string, ReviewTypeMeta> = {
  multiple_choice: { label: "Trắc nghiệm nhiều lựa chọn", short: "Phần I" },
  true_false: { label: "Trắc nghiệm đúng / sai", short: "Phần II" },
  short_answer: { label: "Trắc nghiệm trả lời ngắn", short: "Phần III" },
  essay: { label: "Tự luận", short: "Phần IV" },
};

/** Loại lạ có nhãn riêng, không mượn nhãn Phần I. */
export function reviewTypeMeta(type: string): ReviewTypeMeta {
  return REVIEW_TYPE_META[type] ?? { label: "Loại câu hỏi chưa xác định", short: "Chưa phân loại" };
}

const fmt = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");

/** Vấn đề của riêng một câu, không cần biết cách chia điểm của đề. */
export function reviewQuestionIssues(question: ParsedQuestion): string[] {
  const issues: string[] = [];
  if (question.type === "multiple_choice") {
    const answer = question.correctAnswer;
    if (!question.options?.length || typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer >= question.options.length) {
      issues.push("Thiếu đáp án đúng");
    }
  } else if (question.type === "true_false") {
    const answer = question.correctAnswer;
    if (!Array.isArray(answer) || !question.options?.length || answer.length !== question.options.length) issues.push("Đáp án đúng/sai chưa đủ");
  } else if (question.type === "short_answer") {
    if (!String(question.correctAnswer ?? "").trim() && !question.correctAnswerImageUrl) issues.push("Thiếu đáp án trả lời ngắn");
  } else if (question.type !== "essay") {
    issues.push("Loại câu hỏi chưa xác định");
  }
  if (question.requiresAnswerReview) issues.push("Đáp án cần giáo viên xác nhận");
  const latexIssues = lintQuestion(question);
  if (latexIssues.length > 0) {
    issues.push(hasLatexErrors(latexIssues) ? `LaTeX hiển thị sai (${latexIssues.length} chỗ)` : `LaTeX chưa chuẩn, đã tự sửa (${latexIssues.length} chỗ)`);
  }
  if (question.tikzCode && !question.tikzImageUrl) issues.push("Hình TikZ câu hỏi chưa có ảnh R2");
  if (question.explanationTikzCode && !question.explanationTikzImageUrl) issues.push("Hình TikZ lời giải chưa có ảnh R2");
  return issues;
}

/** Vấn đề điểm của các câu tự luận (theo id câu): chưa có điểm, thang chấm lệch điểm câu. */
export function essayReviewIssues(questions: ParsedQuestion[], part4TotalScore: number): Map<number, string[]> {
  const points = essayQuestionPoints(questions, part4TotalScore);
  const result = new Map<number, string[]>();
  for (const question of questions) {
    if (question.type !== "essay") continue;
    const max = points.get(question.id) ?? 0;
    const total = rubricTotal(question.rubric);
    if (max <= 0) result.set(question.id, ["Chưa có điểm"]);
    else if (question.rubric?.length && Math.abs(total - max) > 1e-9) result.set(question.id, [`Thang chấm ${fmt(total)}đ, câu ${fmt(max)}đ`]);
  }
  return result;
}
