"use client";

import { useRef } from "react";
import { X, ZoomIn } from "lucide-react";

/** Nút phóng to hình của đề: hình trong thẻ câu hỏi bị thu nhỏ cho vừa màn hình nên em cần xem rõ chi tiết. */
export default function FigureZoom({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-center rounded-xl px-3 font-sans text-sm font-semibold text-brand-700 hover:bg-brand-50">
        <ZoomIn size={16} aria-hidden="true" />Phóng to hình
      </button>
      <dialog ref={ref} aria-label={alt} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }} className="m-auto max-h-[96dvh] w-[min(96vw,72rem)] max-w-none rounded-2xl bg-white p-3 backdrop:bg-gray-950/70">
        <div className="flex justify-end">
          <button type="button" onClick={() => ref.current?.close()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 font-sans text-sm font-semibold text-gray-700 hover:bg-gray-100"><X size={18} aria-hidden="true" />Đóng</button>
        </div>
        <div className="max-h-[82dvh] overflow-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} loading="lazy" className="mx-auto h-auto w-full min-w-[36rem] object-contain sm:min-w-0" />
        </div>
      </dialog>
    </>
  );
}
