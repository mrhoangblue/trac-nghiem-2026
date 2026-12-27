/** "Như thi giấy": học sinh nhìn đề, khoanh rồi tô phiếu. Chấm điểm không đổi, chỉ khác giao diện làm bài. */
import type { ParsedQuestion } from "@/utils/latexParser";

/**
 * Giáo viên đặt cách làm cho từng đề:
 * choice: học sinh tự chọn (cũng là cách của mọi đề cũ, chưa có cài đặt này). off: chỉ làm từng câu.
 * copy: thi giấy, đáp án tự chép sang phiếu. self_fill: thi giấy, phải tự tô phiếu.
 */
export type PaperMode = "choice" | "off" | "copy" | "self_fill";
export const normalizePaperMode = (value: unknown): PaperMode => (value === "off" || value === "copy" || value === "self_fill" ? value : "choice");

/** Cách làm của một lượt thi giấy; null là làm từng câu. */
export type PaperStyle = "copy" | "self";
export const readPaperStyle = (value: unknown): PaperStyle | null => (value === "copy" || value === "self" ? value : null);

/** Cách làm thật sự của lượt thi: đề không vừa phiếu thì luôn làm từng câu; giáo viên đã quy định thì bỏ qua lựa chọn của em. */
export function resolvePaperStyle(mode: PaperMode, fits: boolean, wanted: PaperStyle | null): PaperStyle | null {
  if (!fits || mode === "off") return null;
  if (mode === "copy") return "copy";
  return mode === "self_fill" ? "self" : wanted;
}

/** Phiếu lớn nhất: 40 câu Phần I, 8 câu Phần II, 6 câu Phần III. */
export const PAPER_CAPACITY = [40, 8, 6] as const;
/** Hình TikZ chưa đổi thành ảnh rất nặng (mỗi hình 50–100 MB): quá số này thì không mở cả đề một lúc. */
const MAX_LIVE_TIKZ = 3;

/** Đề này có làm được trên phiếu không (đủ chỗ, đúng 4 phương án, không có tự luận)? */
export function fitsPaper(questions: ParsedQuestion[]): boolean {
  const count = { multiple_choice: 0, true_false: 0, short_answer: 0 };
  let liveTikz = 0;
  for (const question of questions) {
    if (!(question.type in count)) return false;
    count[question.type as keyof typeof count] += 1;
    if (question.type !== "short_answer" && question.options?.length !== 4) return false;
    if (question.tikzCode && !question.tikzImageUrl) liveTikz += 1;
  }
  return questions.length > 0 && liveTikz <= MAX_LIVE_TIKZ
    && count.multiple_choice <= PAPER_CAPACITY[0] && count.true_false <= PAPER_CAPACITY[1] && count.short_answer <= PAPER_CAPACITY[2];
}
