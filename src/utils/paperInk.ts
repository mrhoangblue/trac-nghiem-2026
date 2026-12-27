/** Nháp trên đề của lượt làm "Như thi giấy": thông số dùng chung cho máy chủ và trình duyệt. */

/** Đủ cho cả một bài nháp dày (thường vài chục KB). */
export const INK_MAX_CHARS = 1_000_000;
/** Nháp chỉ giữ tạm để xem cạnh lời giải. */
export const INK_KEEP_DAYS = 30;
/** Sau khi nộp vẫn nhận lần đẩy cuối (mạng chậm), rồi khóa. */
export const INK_AFTER_SUBMIT_MS = 30 * 60 * 1000;

export const inkObjectKey = (submissionId: string) => `paper-ink/${encodeURIComponent(submissionId)}.json`;
export const inkExpired = (savedAtMillis: number, now: number) => now - savedAtMillis > INK_KEEP_DAYS * 24 * 60 * 60 * 1000;

/** Còn nhận nháp của lượt này không: đang làm, hoặc vừa nộp xong. */
export function acceptsInk(status: unknown, submittedAtMillis: number | null, now: number): boolean {
  return status === "IN_PROGRESS" || (status === "COMPLETED" && submittedAtMillis !== null && now - submittedAtMillis < INK_AFTER_SUBMIT_MS);
}
