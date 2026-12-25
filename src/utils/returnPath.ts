/** Nơi học sinh đang đứng khi bị chuyển sang trang điền hồ sơ, để điền xong quay lại đúng chỗ. */
const STORAGE_KEY = "after-onboarding";

/** Chỉ nhận link mời lớp và link đề trong web; mọi địa chỉ khác trả null. */
export function onboardingReturnPath(path: string | null): string | null {
  return path && /^\/(?:join|quiz)\/[A-Za-z0-9_-]+$/.test(path) ? path : null;
}

export function rememberReturnPath(path: string) {
  const target = onboardingReturnPath(path);
  if (!target) return;
  try { window.sessionStorage.setItem(STORAGE_KEY, target); } catch { /* bị chặn: điền hồ sơ xong về trang chủ */ }
}

export function readReturnPath(): string | null {
  try { return onboardingReturnPath(window.sessionStorage.getItem(STORAGE_KEY)); } catch { return null; }
}

export function clearReturnPath() {
  try { window.sessionStorage.removeItem(STORAGE_KEY); } catch { /* bỏ qua */ }
}
