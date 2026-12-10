/** Nhắc học sinh khi nộp bài sớm (exam.warnEarlySubmit). Chỉ nhắc, không chặn nộp. */
import { normalizeHonorific } from "@/utils/teacherHonorific";

/** Khoảng cuối giờ được nộp mà không bị nhắc: 10 phút, đề dưới 50 phút thì 20% thời lượng. */
export function finalWindowSeconds(durationMinutes: number): number {
  return Math.min(10 * 60, Math.round(durationMinutes * 60 * 0.2));
}

export function isEarlySubmit(enabled: boolean | undefined, durationMinutes: number, remainingSeconds: number): boolean {
  return enabled === true && remainingSeconds > finalWindowSeconds(durationMinutes);
}

/** Số giây còn lại, cùng cách tính với đồng hồ làm bài: hết thời lượng hoặc tới giờ đóng đề. */
export function remainingExamSeconds(
  timing: { duration: number; endTime: string | null },
  startedAtMillis: number | null,
  nowMillis: number,
): number {
  const elapsed = startedAtMillis === null ? 0 : Math.floor((nowMillis - startedAtMillis) / 1000);
  const closeRemaining = timing.endTime
    ? Math.floor((new Date(timing.endTime).getTime() - nowMillis) / 1000)
    : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(timing.duration * 60 - elapsed, closeRemaining));
}

export function earlySubmitHeadline(teacherName?: string, honorific?: string): string {
  const name = teacherName?.trim();
  return `${normalizeHonorific(honorific) ?? "Thầy/Cô"}${name ? ` ${name}` : ""} cảnh báo: em không nên nộp bài sớm!`;
}
