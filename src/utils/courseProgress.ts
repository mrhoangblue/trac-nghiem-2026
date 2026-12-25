import type { ClassCourseLesson, ClassCourseResource } from "@/utils/classroomTypes";

export function progressDocumentId(classId: string, courseId: string, studentId: string): string {
  return `${classId}_${courseId}_${studentId}`;
}

export function flattenCourseResources(lessons: ClassCourseLesson[]): ClassCourseResource[] {
  return lessons.flatMap((lesson) => lesson.resources);
}

/** Thời gian xem tối thiểu mặc định (giây) khi giáo viên không đặt riêng. */
const DEFAULT_MIN_SECONDS: Record<string, number> = { video: 60, pdf: 30, slides: 30 };
export const MAX_MIN_SECONDS = 3600;

/** Số giây phải xem trước khi hoàn thành một tài nguyên (bài kiểm tra dùng điểm sàn nên là 0). */
export function requiredWatchSeconds(resource: Pick<ClassCourseResource, "type" | "minSeconds">): number {
  if (resource.type === "exam") return 0;
  if (typeof resource.minSeconds === "number" && Number.isFinite(resource.minSeconds)) {
    return Math.min(MAX_MIN_SECONDS, Math.max(0, Math.round(resource.minSeconds)));
  }
  return DEFAULT_MIN_SECONDS[resource.type] ?? 30;
}

/** Điểm tính cho một lần tải nhịp xem: thời gian thật từ nhịp trước, tối đa 20 giây; nhịp dồn dập không được cộng. */
export function heartbeatCredit(previousMillis: number | null, nowMillis: number): number {
  if (previousMillis === null) return 0;
  const elapsed = (nowMillis - previousMillis) / 1000;
  if (!Number.isFinite(elapsed) || elapsed < 5) return 0;
  return Math.min(20, Math.round(elapsed));
}

/** Điểm cao nhất đã được công bố trong các bài nộp; null nếu chưa có bài nào chấm xong. */
export function bestPublishedScore(submissions: Array<{ gradingStatus?: unknown; scores?: { total?: unknown } }>): number | null {
  let best: number | null = null;
  for (const submission of submissions) {
    if (submission.gradingStatus === "pending") continue;
    const total = submission.scores?.total;
    if (typeof total === "number" && Number.isFinite(total) && (best === null || total > best)) best = total;
  }
  return best;
}

/** Địa chỉ nhúng YouTube có bật API để biết video đang phát; null với trang nhúng khác. */
export function trackedEmbedUrl(embedUrl: string, origin: string): string | null {
  if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//.test(embedUrl)) return null;
  const url = new URL(embedUrl);
  url.searchParams.set("enablejsapi", "1");
  url.searchParams.set("playsinline", "1");
  url.searchParams.set("origin", origin);
  return url.toString();
}

/** Tin nhắn của trình phát YouTube → đang phát hay không; null khi tin không nói về trạng thái. */
export function youtubePlaying(data: unknown): boolean | null {
  if (typeof data !== "string") return null;
  try {
    const { event, info } = JSON.parse(data) as { event?: unknown; info?: unknown };
    const state = event === "onStateChange" ? info
      : (event === "infoDelivery" || event === "initialDelivery") && info && typeof info === "object" ? (info as { playerState?: unknown }).playerState
      : undefined;
    return typeof state === "number" && state !== 3 ? state === 1 : null; // 3 = đang tải thêm, giữ trạng thái cũ
  } catch {
    return null;
  }
}
