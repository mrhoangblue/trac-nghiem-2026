"use client";

import { useEffect } from "react";

/** Tên lớp, tên đề trên thẻ trình duyệt: mở nhiều thẻ vẫn phân biệt được. Chưa có tên thì giữ tên trang. */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} | Thầy Hoàng Blue`;
  }, [title]);
}
