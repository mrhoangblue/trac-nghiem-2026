/** Chỗ em học dở trong từng khóa, lưu trên máy này theo tài khoản: mục đang mở và trang PDF đang đọc. */
interface LessonPlace { resourceId?: string; pages?: Record<string, number> }

const keyOf = (uid: string, courseId: string) => `lesson-place:v1:${uid}:${courseId}`;

export function readPlace(uid: string, courseId: string): LessonPlace {
  try { return JSON.parse(window.localStorage.getItem(keyOf(uid, courseId)) ?? "{}") as LessonPlace; } catch { return {}; }
}

export function savePlace(uid: string, courseId: string, change: { resourceId?: string; page?: { resourceId: string; number: number } }): void {
  try {
    const place = readPlace(uid, courseId);
    if (change.resourceId) place.resourceId = change.resourceId;
    if (change.page) place.pages = { ...place.pages, [change.page.resourceId]: change.page.number };
    window.localStorage.setItem(keyOf(uid, courseId), JSON.stringify(place));
  } catch { /* hết chỗ hoặc bị chặn: lần sau mở từ đầu */ }
}
