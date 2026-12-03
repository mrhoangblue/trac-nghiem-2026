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
