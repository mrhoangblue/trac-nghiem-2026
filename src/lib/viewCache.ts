/**
 * Bản sao màn hình gần nhất trong sessionStorage: mở lại trang thì hiện ngay rồi
 * cập nhật ngầm. Khóa luôn kèm uid để đổi tài khoản không thấy dữ liệu của nhau.
 */
const PREFIX = "view:v1:";
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function readView<T>(uid: string, key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(`${PREFIX}${uid}:${key}`);
    if (!raw) return null;
    const { at, data } = JSON.parse(raw) as { at: number; data: T };
    return Date.now() - at < MAX_AGE_MS ? data : null;
  } catch {
    return null;
  }
}

export function writeView(uid: string, key: string, data: unknown): void {
  try {
    window.sessionStorage.setItem(`${PREFIX}${uid}:${key}`, JSON.stringify({ at: Date.now(), data }));
  } catch { /* hết chỗ hoặc bị chặn: lần sau tải lại từ máy chủ */ }
}

export function dropView(uid: string, key: string): void {
  try { window.sessionStorage.removeItem(`${PREFIX}${uid}:${key}`); } catch { /* bỏ qua */ }
}

/** Chương em mở gần nhất trên máy này, để trang Hôm nay đưa em học tiếp đúng chỗ. */
export interface LastCourse { id: string; title: string; href: string; coverImageUrl: string; lessons: number; total: number; done: number }
const COURSE_PREFIX = "last-course:v1:";
export function rememberCourse(uid: string, course: LastCourse): void {
  try { window.localStorage.setItem(COURSE_PREFIX + uid, JSON.stringify(course)); } catch { /* bị chặn: chỉ mất lối tắt */ }
}
export function recallCourse(uid: string): LastCourse | null {
  try { return JSON.parse(window.localStorage.getItem(COURSE_PREFIX + uid) ?? "null") as LastCourse | null; } catch { return null; }
}

/** Đăng xuất: xóa mọi bản sao trên máy. */
export function clearViews(): void {
  try {
    Object.keys(window.localStorage).filter((key) => key.startsWith(COURSE_PREFIX)).forEach((key) => window.localStorage.removeItem(key));
    Object.keys(window.sessionStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => window.sessionStorage.removeItem(key));
  } catch { /* bỏ qua */ }
}
