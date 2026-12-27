"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Không thu chữ dưới mức này: nhỏ hơn thì khó đọc, thà kéo ngang. */
const MIN_SCALE = 0.82;

/**
 * Bảng hoặc công thức rộng hơn màn hình: thu chữ một chút cho vừa; vẫn chưa vừa thì cho kéo ngang
 * và nói rõ là còn nội dung bên phải, để em không bỏ sót số liệu.
 */
export default function WideContent({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    // KaTeX tự cuộn ở .katex-display; bảng cuộn ở khung bọc ngoài.
    const scroller = box.querySelector<HTMLElement>(".katex-display") ?? box;
    let width = -1;
    const mark = () => setMore(scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft > 6);
    const measure = () => {
      width = box.clientWidth;
      if (!width) return;
      box.style.fontSize = "";
      const need = scroller.scrollWidth;
      let scale = Math.max(MIN_SCALE, Math.floor((scroller.clientWidth / need) * 100) / 100);
      if (scale < 1) box.style.fontSize = `${scale}em`;
      // Viền bảng không thu theo chữ nên có thể còn dư vài điểm ảnh: thu thêm chút để không mất viền phải.
      for (let step = 0; step < 3 && scale > MIN_SCALE - 0.04; step += 1) {
        const over = scroller.scrollWidth - scroller.clientWidth;
        if (over <= 0 || over > 8) break;
        scale -= 0.02;
        box.style.fontSize = `${scale}em`;
      }
      mark();
    };
    // Chỉ đo lại khi bề ngang đổi: thu chữ làm chiều cao đổi, theo dõi cả chiều cao sẽ thành vòng lặp.
    const observer = new ResizeObserver(() => { if (Math.abs(box.clientWidth - width) > 1) measure(); });
    observer.observe(box);
    scroller.addEventListener("scroll", mark, { passive: true });
    void document.fonts?.ready.then(measure);
    return () => { observer.disconnect(); scroller.removeEventListener("scroll", mark); };
  }, []);

  return (
    <span className="relative block max-w-full">
      <span ref={ref} className={`block max-w-full overflow-x-auto overflow-y-hidden ${more ? "[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)]" : ""}`}>{children}</span>
      {more && <span className="mt-1 block text-right font-sans text-[13px] font-semibold leading-5 text-brand-700">Kéo ngang để xem hết →</span>}
    </span>
  );
}
