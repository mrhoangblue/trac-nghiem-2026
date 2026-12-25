import { ESSAY_UPLOAD_GRACE_MINUTES } from "@/utils/examStructure";

/** Bù cho mạng chậm: nộp trễ trong khoảng này vẫn tính là đúng giờ. */
export const ATTEMPT_GRACE_MS = 2 * 60 * 1000;
/** Trễ hơn mức này thì không mở thêm khung nộp ảnh tự luận; giáo viên có thể reset riêng phần tự luận. */
const ESSAY_LATE_LIMIT_MS = 30 * 60 * 1000;

export interface AttemptLimits { durationMinutes: number; closesAtMillis: number | null }

/** Hết thời lượng hoặc tới giờ đóng đề, cái nào tới trước. */
export function attemptDeadline(limits: AttemptLimits, startedAtMillis: number): number {
  return Math.min(startedAtMillis + limits.durationMinutes * 60_000, limits.closesAtMillis ?? Number.POSITIVE_INFINITY);
}

export function isLateAttempt(deadline: number | null, now: number): boolean {
  return deadline !== null && now > deadline + ATTEMPT_GRACE_MS;
}

export function attemptClock(limits: AttemptLimits, startedAtMillis: number, now: number): { elapsedSeconds: number; remainingSeconds: number } {
  return {
    elapsedSeconds: Math.max(0, Math.floor((now - startedAtMillis) / 1000)),
    remainingSeconds: Math.max(0, Math.floor((attemptDeadline(limits, startedAtMillis) - now) / 1000)),
  };
}

export function essayWindowEnd(deadline: number | null, now: number): number {
  return deadline !== null && now - deadline > ESSAY_LATE_LIMIT_MS ? now : now + ESSAY_UPLOAD_GRACE_MINUTES * 60_000;
}

export function hasAnyAnswer(answersJson: unknown): boolean {
  if (typeof answersJson !== "string") return false;
  try {
    const { p1Ans, p2Ans, p3Ans } = JSON.parse(answersJson) as Record<string, Record<string, unknown> | undefined>;
    return Object.values(p1Ans ?? {}).some((value) => value !== null && value !== undefined)
      || Object.values(p2Ans ?? {}).some((row) => Array.isArray(row) && row.some((value) => value !== null && value !== undefined))
      || Object.values(p3Ans ?? {}).some((value) => String(value ?? "").trim() !== "");
  } catch {
    return false;
  }
}
