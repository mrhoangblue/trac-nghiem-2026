/** Thời gian mở lại khung nộp ảnh khi giáo viên reset phần tự luận. */
export const ESSAY_RESET_MINUTES = 10;
const MAX_RESET_MINUTES = 120;

const ESSAY_FILE_PREFIX = "essay-submissions/";

type SubmissionLike = { id: string; data: Record<string, unknown>; submittedAtMillis: number };

/**
 * Lượt cần mở lại phần tự luận: lượt đã nộp gần nhất có giai đoạn tự luận
 * (chờ chấm hoặc đã chấm), không tính lượt giáo viên làm thử.
 */
export function pickEssayResetTarget<T extends SubmissionLike>(submissions: T[]): T | null {
  const candidates = submissions.filter(({ data }) => data.status === "COMPLETED"
    && (data.gradingStatus === "pending" || data.gradingStatus === "graded")
    && data.isTeacherPreview !== true);
  candidates.sort((left, right) => right.submittedAtMillis - left.submittedAtMillis);
  return candidates[0] ?? null;
}

/** Key ảnh/PDF tự luận của các lượt nộp, để xoá khỏi kho khi reset. */
export function essayFileKeysOf(submissions: Array<Record<string, unknown>>): string[] {
  const keys = new Set<string>();
  for (const data of submissions) {
    const files = (data.essay as { files?: unknown } | undefined)?.files;
    if (!Array.isArray(files)) continue;
    for (const file of files) {
      const key = (file as { key?: unknown } | null)?.key;
      if (typeof key === "string" && key.startsWith(ESSAY_FILE_PREFIX) && !key.includes("..")) keys.add(key);
    }
  }
  return [...keys];
}

export function essayResetMinutes(value: unknown): number {
  const minutes = Math.round(Number(value));
  if (value === undefined || value === null || !Number.isFinite(minutes)) return ESSAY_RESET_MINUTES;
  return Math.min(MAX_RESET_MINUTES, Math.max(1, minutes));
}

export type OpenWindowUnit = "minute" | "hour";

/** Hạn mặc định để học sinh mở bài sau khi giáo viên reset tự luận. */
export const ESSAY_OPEN_WINDOW_DEFAULT: { value: number; unit: OpenWindowUnit } = { value: 24, unit: "hour" };
const MAX_OPEN_WINDOW_MINUTES = 30 * 24 * 60;

/** Đổi hạn mở bài (số + đơn vị phút/giờ) ra phút, giới hạn 1 phút – 30 ngày. */
export function essayOpenWindowMinutes(value: unknown, unit: unknown): number {
  const amount = Number(value);
  const minutes = value === undefined || value === null || !Number.isFinite(amount)
    ? ESSAY_OPEN_WINDOW_DEFAULT.value * 60
    : Math.round(amount * (unit === "minute" ? 1 : 60));
  return Math.min(MAX_OPEN_WINDOW_MINUTES, Math.max(1, minutes));
}

const toMillis = (value: unknown): number | null => {
  const millis = (value as { toMillis?: () => number } | null | undefined)?.toMillis?.();
  return typeof millis === "number" && Number.isFinite(millis) ? millis : null;
};

/**
 * Lượt được giáo viên reset tự luận, đang chờ học sinh mở bài: chưa bắt đầu
 * tính giờ nộp và còn trong hạn mở. Học sinh mở bài thì mới tính `minutes` phút.
 */
export function pendingEssayReopen(data: Record<string, unknown>, now: number): { minutes: number; openByMillis: number } | null {
  if (data.status !== "COMPLETED" || data.gradingStatus !== "pending") return null;
  const essay = (data.essay ?? {}) as { reopen?: { minutes?: unknown; openBy?: unknown }; uploadDeadline?: unknown; finalizedAt?: unknown };
  if (!essay.reopen || essay.uploadDeadline || essay.finalizedAt) return null;
  const openByMillis = toMillis(essay.reopen.openBy);
  if (openByMillis === null || now >= openByMillis) return null;
  return { minutes: essayResetMinutes(essay.reopen.minutes), openByMillis };
}
