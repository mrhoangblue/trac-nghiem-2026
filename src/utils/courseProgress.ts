import type { ClassCourseLesson, ClassCourseResource } from "@/utils/classroomTypes";

export function progressDocumentId(classId: string, courseId: string, studentId: string): string {
  return `${classId}_${courseId}_${studentId}`;
}

export function flattenCourseResources(lessons: ClassCourseLesson[]): ClassCourseResource[] {
  return lessons.flatMap((lesson) => lesson.resources);
}

/** Lời giải nhận ra theo tên giáo viên đặt: "Lời giải…", "Đáp án…", đuôi "_GV", "Bản giáo viên". */
export function isSolutionResource(resource: Pick<ClassCourseResource, "title" | "type">): boolean {
  return resource.type !== "exam" && /lời giải|đáp án|bản giáo viên|(^|[\s_-])gv\s*$/i.test(resource.title.normalize("NFC"));
}

/**
 * Nội dung còn phải học trước khi mở được `resourceId`; null khi mở được, undefined khi không có trong khóa.
 * Học sinh vào thẳng bài nào cũng được, trừ hai trường hợp:
 * - lời giải chờ em học xong phiếu đứng trước nó trong cùng bài;
 * - bài kiểm tra có điểm sàn chặn mọi nội dung đứng sau cho tới khi đạt.
 */
export function resourceBlocker(lessons: ClassCourseLesson[], resourceId: string, completed: ReadonlySet<string>): ClassCourseResource | null | undefined {
  const all = flattenCourseResources(lessons);
  const index = all.findIndex((item) => item.id === resourceId);
  if (index < 0) return undefined;
  const gate = all.slice(0, index).find((item) => item.type === "exam" && (item.passScore ?? 0) > 0 && !completed.has(item.id));
  if (gate) return gate;
  if (!isSolutionResource(all[index])) return null;
  const siblings = lessons.find((lesson) => lesson.resources.some((item) => item.id === resourceId))?.resources ?? [];
  const position = siblings.findIndex((item) => item.id === resourceId);
  return siblings.slice(0, position).find((item) => !isSolutionResource(item) && !completed.has(item.id)) ?? null;
}

/** Vừa học xong `doneId`: mục chưa học kế tiếp, hết phía sau thì quay lại mục đã bỏ qua; null khi không còn mục nào học được. */
export function stepAfterDone(lessons: ClassCourseLesson[], doneId: string, completed: ReadonlySet<string>): string | null {
  const all = flattenCourseResources(lessons);
  const now = new Set(completed).add(doneId);
  const index = all.findIndex((item) => item.id === doneId);
  return [...all.slice(index + 1), ...all.slice(0, index)].find((item) => !now.has(item.id) && resourceBlocker(lessons, item.id, now) === null)?.id ?? null;
}

/** Nút đi tiếp ở mục đã học: mục kế tiếp, hoặc mục còn sót khi kế tiếp đang khóa hay đã hết; null khi không còn gì mở được. */
export function followingStep(lessons: ClassCourseLesson[], activeId: string, completed: ReadonlySet<string>): { kind: "next" | "missed"; id: string } | { kind: "done" } | null {
  const all = flattenCourseResources(lessons);
  const next = all[all.findIndex((item) => item.id === activeId) + 1];
  if (next && resourceBlocker(lessons, next.id, completed) === null) return { kind: "next", id: next.id };
  const missed = all.find((item) => item.id !== activeId && !completed.has(item.id) && resourceBlocker(lessons, item.id, completed) === null);
  if (missed) return { kind: "missed", id: missed.id };
  return all.every((item) => completed.has(item.id)) ? { kind: "done" } : null;
}

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };

function chapterNumber(title: string): number {
  const found = title.normalize("NFC").match(/^\s*chương\s+([ivx]+|\d+)(?![\p{L}\d])/iu)?.[1].toUpperCase();
  if (!found) return Number.MAX_SAFE_INTEGER;
  return ROMAN[found] ?? (Number(found) || Number.MAX_SAFE_INTEGER);
}

/** Xếp "Chương I … Chương VI" theo số chương; tên khác giữ thứ tự cũ, đứng sau. */
export function compareCourseTitles(a: string, b: string): number {
  return chapterNumber(a) - chapterNumber(b);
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
export function trackedEmbedUrl(embedUrl: string, origin: string, start = 0): string | null {
  if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//.test(embedUrl)) return null;
  const url = new URL(embedUrl);
  url.searchParams.set("enablejsapi", "1");
  url.searchParams.set("playsinline", "1");
  url.searchParams.set("origin", origin);
  if (start > 0) url.searchParams.set("start", String(start));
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

/** Tin nhắn của trình phát YouTube → giây đang phát và độ dài video; null khi tin không nói về thời gian. */
export function youtubeTime(data: unknown): { at: number; of?: number } | null {
  if (typeof data !== "string") return null;
  try {
    const { info } = JSON.parse(data) as { info?: { currentTime?: unknown; duration?: unknown } | null };
    if (typeof info?.currentTime !== "number") return null;
    return { at: info.currentTime, ...(typeof info.duration === "number" && info.duration > 0 ? { of: info.duration } : {}) };
  } catch {
    return null;
  }
}
