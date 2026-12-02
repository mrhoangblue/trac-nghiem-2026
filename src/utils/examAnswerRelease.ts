import { formatDateTime } from "@/utils/examTypes";
import { normalizeTargetType, sanitizeTargetClassIds } from "@/utils/examAudience";

interface ExamAudience {
  targetType?: unknown;
  targetClassIds?: unknown;
}

function audienceKey(audience: ExamAudience): string {
  const type = normalizeTargetType(audience.targetType);
  const ids = [...new Set(sanitizeTargetClassIds(type, audience.targetClassIds))].sort();
  return `${type}|${ids.join(",")}`;
}

/**
 * Đối tượng được giao đề có đổi không (phạm vi hoặc tập lớp). Dấu "đã công bố đáp án"
 * chỉ đúng với nhóm học sinh cũ; đổi nhóm thì phải công bố lại, nếu không học sinh
 * mới sẽ thấy đáp án ngay khi nộp.
 */
export function examAudienceChanged(previous: ExamAudience, next: ExamAudience): boolean {
  return audienceKey(previous) !== audienceKey(next);
}

export type AnswerReleaseMode = "on_submit" | "all_submitted" | "manual" | "after_close";

export function isAnswerReleaseMode(value: unknown): value is AnswerReleaseMode {
  return value === "on_submit" || value === "all_submitted" || value === "manual" || value === "after_close";
}

export function answerReleaseMessage(mode: unknown, releaseAtMillis: number | null): string {
  if (mode === "all_submitted") return "Đáp án và lời giải sẽ hiện khi tất cả học sinh được giao đã nộp bài.";
  if (mode === "manual") return "Đáp án và lời giải sẽ hiện khi giáo viên công bố.";
  if (releaseAtMillis) return `Đáp án và lời giải sẽ hiện sau khi đề đóng lúc ${formatDateTime(new Date(releaseAtMillis).toISOString())}.`;
  return "Đáp án và lời giải chưa được công bố.";
}
