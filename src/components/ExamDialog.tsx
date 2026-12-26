"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Khung hộp thoại lúc làm bài. Dùng <dialog> gốc: phím Tab không lọt ra đề phía sau,
 * đóng lại thì tiêu điểm về đúng nút vừa bấm. Nút nên bấm nhất đánh dấu data-autofocus.
 */
export default function ExamDialog({ labelledBy, describedBy, onEscape, children }: {
  labelledBy: string;
  describedBy?: string;
  /** Không truyền: phím Esc không đóng (em phải bấm nút). */
  onEscape?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref} role="alertdialog" aria-labelledby={labelledBy} aria-describedby={describedBy}
      // Chrome cho Esc lần hai đóng thẳng hộp dù đã chặn onCancel, nên chặn từ phím.
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onEscape?.(); } }}
      onCancel={(event) => { event.preventDefault(); onEscape?.(); }}
      className="fixed inset-0 m-0 grid h-dvh max-h-none w-screen max-w-none place-items-center overflow-y-auto bg-transparent p-4 text-inherit backdrop:bg-indigo-950/60 backdrop:backdrop-blur-md"
    >
      {children}
    </dialog>
  );
}
