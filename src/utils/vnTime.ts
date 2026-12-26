/** Ngày giờ in ra từ máy chủ (thông báo, email). Máy chủ chạy giờ quốc tế nên phải nêu rõ múi giờ. */
export function formatVnDateTime(date: Date): string {
  return date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
}
