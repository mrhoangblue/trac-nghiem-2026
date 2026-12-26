/** Chỗ em học dở trong từng khóa, lưu trên máy này theo tài khoản: mục đang mở và trang PDF đang đọc. */
interface LessonPlace { resourceId?: string; pages?: Record<string, number>; times?: Record<string, { at: number; of?: number }> }

const keyOf = (uid: string, courseId: string) => `lesson-place:v1:${uid}:${courseId}`;

export function readPlace(uid: string, courseId: string): LessonPlace {
  try { return JSON.parse(window.localStorage.getItem(keyOf(uid, courseId)) ?? "{}") as LessonPlace; } catch { return {}; }
}

export function savePlace(uid: string, courseId: string, change: { resourceId?: string; page?: { resourceId: string; number: number }; time?: { resourceId: string; at: number; of?: number } }): void {
  try {
    const place = readPlace(uid, courseId);
    if (change.resourceId) place.resourceId = change.resourceId;
    if (change.page) place.pages = { ...place.pages, [change.page.resourceId]: change.page.number };
    if (change.time) place.times = { ...place.times, [change.time.resourceId]: { at: change.time.at, of: change.time.of ?? place.times?.[change.time.resourceId]?.of } };
    window.localStorage.setItem(keyOf(uid, courseId), JSON.stringify(place));
  } catch { /* hết chỗ hoặc bị chặn: lần sau mở từ đầu */ }
}

/** Phút video hoặc trang tài liệu đang xem ngay lúc này, để gắn vào câu hỏi. */
let now: { resourceId: string; at: number } | null = null;
export const markMoment = (resourceId: string, at: number) => { now = { resourceId, at }; };
export const currentMoment = (resourceId: string) => now?.resourceId === resourceId ? now.at : null;
