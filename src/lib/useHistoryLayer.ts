"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Lớp phủ (toàn màn hình, tấm trượt) mà nút Lùi của điện thoại đóng lại,
 * thay vì đưa em ra khỏi trang đang học.
 */
export function useHistoryLayer(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onBack = () => setOpen(false);
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [open]);
  const show = useCallback(() => {
    window.history.pushState(null, "", window.location.href);
    setOpen(true);
  }, []);
  // Gỡ luôn mục lịch sử vừa thêm; sự kiện popstate sẽ đóng lớp phủ.
  const hide = useCallback(() => window.history.back(), []);
  return [open, show, hide];
}
