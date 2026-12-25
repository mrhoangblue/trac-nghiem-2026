/** Nhắc học sinh khi nộp bài sớm (exam.warnEarlySubmit). Chỉ nhắc, không chặn nộp. */
import { normalizeHonorific } from "@/utils/teacherHonorific";

/** Khoảng cuối giờ được nộp mà không bị nhắc: 10 phút, đề dưới 50 phút thì 20% thời lượng. */
export function finalWindowSeconds(durationMinutes: number): number {
  return Math.min(10 * 60, Math.round(durationMinutes * 60 * 0.2));
}

export function isEarlySubmit(enabled: boolean | undefined, durationMinutes: number, remainingSeconds: number): boolean {
  return enabled === true && remainingSeconds > finalWindowSeconds(durationMinutes);
}

export function earlySubmitHeadline(teacherName?: string, honorific?: string): string {
  const name = teacherName?.trim();
  return `${normalizeHonorific(honorific) ?? "Thầy/Cô"}${name ? ` ${name}` : ""} cảnh báo: em không nên nộp bài sớm!`;
}
