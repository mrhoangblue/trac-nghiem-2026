"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-gray-200 pl-4 pr-1.5">
      <h2 className="font-display text-base font-bold text-gray-900">{title}</h2>
      <button type="button" onClick={onClose} aria-label={`Đóng ${title.toLowerCase()}`} className="grid h-11 w-11 place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={19} aria-hidden="true" /></button>
    </div>
  );
}

/**
 * Màn hẹp: tấm trượt từ dưới (điện thoại dọc) hoặc ngăn bên (iPad, điện thoại ngang).
 * Luôn nằm sẵn trong trang nên đóng lại vẫn giữ chữ đang gõ.
 */
export default function Sheet({ open, onClose, title, side = "right", children }: { open: boolean; onClose: () => void; title: string; side?: "left" | "right"; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref} aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className={`fixed m-0 hidden max-h-none max-w-none flex-col overflow-hidden bg-white p-0 text-inherit open:flex backdrop:bg-gray-950/50 max-sm:tall:inset-x-0 max-sm:tall:bottom-0 max-sm:tall:top-auto max-sm:tall:h-auto max-sm:tall:max-h-[85dvh] max-sm:tall:w-full max-sm:tall:rounded-t-3xl sm:inset-y-0 sm:h-dvh sm:w-[22rem] short:inset-y-0 short:h-dvh short:w-[22rem] ${side === "left" ? "sm:left-0 sm:right-auto short:left-0 short:right-auto" : "sm:left-auto sm:right-0 short:left-auto short:right-0"}`}
    >
      <PanelHead title={title} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">{children}</div>
    </dialog>
  );
}
