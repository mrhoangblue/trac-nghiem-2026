import { formatDateTime } from "@/utils/examTypes";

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
