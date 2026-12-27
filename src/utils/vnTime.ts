/** Ngày giờ in ra từ máy chủ (thông báo, email). Máy chủ chạy giờ quốc tế nên phải nêu rõ múi giờ. */
export function formatVnDateTime(date: Date): string {
  return date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
}

const VN_OFFSET = 7 * 3_600_000;
export const DAY_MS = 86_400_000;
/** Số thứ tự ngày theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */
export const vnDay = (millis: number) => Math.floor((millis + VN_OFFSET) / DAY_MS);
/** 0 giờ (giờ Việt Nam) của một ngày theo số thứ tự. */
export const vnDayStart = (day: number) => day * DAY_MS - VN_OFFSET;
