/** Phiếu trả lời của Bộ và của chamthi có 4 ô cho mỗi câu Phần III; dấu trừ và dấu phẩy đều chiếm một ô. */
export const SHORT_ANSWER_CELLS = 4;

/** Trả lý do đáp án trả lời ngắn không tô được lên phiếu; null là tô được. */
export function shortAnswerProblem(answer: unknown): string | null {
  const text = String(answer ?? "").replace(/[\s$]/g, "").replace(/\{,\}/g, ",").replace(/\./g, ",").replace(/−/g, "-");
  if (!text) return "chưa có đáp án";
  if (!/^-?\d+(,\d+)?$/.test(text)) return "đáp án phải là một số viết bằng chữ số, dấu trừ, dấu phẩy";
  if (text.length > SHORT_ANSWER_CELLS) return `đáp án dài ${text.length} ký tự, phiếu chỉ có ${SHORT_ANSWER_CELLS} ô (tính cả dấu trừ, dấu phẩy)`;
  return null;
}
