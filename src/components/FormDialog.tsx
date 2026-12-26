"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Loader2, X } from "lucide-react";

/**
 * Hộp thoại có biểu mẫu của giáo viên: tiêu đề và nút lưu luôn trong tầm mắt, phần giữa cuộn.
 * Điện thoại chiếm cả màn hình. Bấm ra ngoài không đóng để khỏi mất chữ đang gõ.
 */
export default function FormDialog({ title, description, onClose, onSubmit, submitLabel, cancelLabel = "Hủy", busy = false, busyLabel = "Đang lưu…", disabled = false, danger = false, error, size = "md", children }: {
  title: string;
  description?: string;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  danger?: boolean;
  error?: string | null;
  size?: "sm" | "md" | "lg";
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  const close = () => { if (!busy) onClose(); };
  // Hộp nhỏ (xác nhận, đổi hạn) vẫn là hộp giữa màn trên điện thoại.
  const small = size === "sm";
  return (
    <dialog
      ref={ref} aria-labelledby={titleId}
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); close(); } }}
      onCancel={(event) => { event.preventDefault(); close(); }}
      className={`fixed inset-0 m-0 grid h-dvh max-h-none w-screen max-w-none place-items-center overflow-hidden bg-transparent text-inherit backdrop:bg-gray-950/55 ${small ? "p-4" : "p-0 sm:p-5"}`}
    >
      <form
        onSubmit={(event) => { event.preventDefault(); if (!busy && !disabled) onSubmit(); }}
        className={`flex w-full flex-col overflow-hidden bg-white shadow-2xl ${small ? "max-h-full max-w-md rounded-2xl" : `h-dvh sm:h-auto sm:max-h-full sm:rounded-2xl ${size === "lg" ? "sm:max-w-3xl" : "sm:max-w-xl"}`}`}
      >
        <div className="flex shrink-0 items-start gap-2 border-b border-gray-200 py-2 pl-5 pr-2">
          <div className="min-w-0 flex-1 py-2">
            <h2 id={titleId} className="font-display text-lg font-bold leading-6 text-gray-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm leading-5 text-gray-600">{description}</p>}
          </div>
          <button type="button" onClick={close} aria-label="Đóng" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={19} aria-hidden="true" /></button>
        </div>
        {children && <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>}
        <div className="shrink-0 border-t border-gray-200 px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-3 rounded-xl border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-sm font-semibold text-danger-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} disabled={busy} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-50">{cancelLabel}</button>
            <button disabled={busy || disabled} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-50 ${danger ? "bg-danger-600 hover:bg-danger-700" : "edu-btn"}`}>
              {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}{busy ? busyLabel : submitLabel}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
