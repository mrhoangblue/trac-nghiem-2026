"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { MoreHorizontal, type LucideIcon } from "lucide-react";

export interface MenuAction {
  label: string;
  icon: LucideIcon;
  onSelect?: () => void;
  href?: string;
  /** Mở ở tab mới. */
  newTab?: boolean;
  danger?: boolean;
  disabled?: boolean;
  badge?: number;
}

const WIDTH = 232;

/**
 * Nút "⋯" gom các việc ít dùng. Danh sách nằm ở lớp trên cùng (popover) nên không bị
 * khung cuộn cắt mất; bấm ra ngoài hoặc Esc là đóng.
 */
export default function ActionMenu({ label, items, children, className }: {
  /** Tên đọc cho trình đọc màn hình, ví dụ "Thao tác khác với Bài tập số 1". */
  label: string;
  items: MenuAction[];
  children?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Cuộn trang thì danh sách không còn nằm cạnh nút: đóng lại.
  useEffect(() => {
    if (!open) return;
    const close = () => menuRef.current?.hidePopover();
    window.addEventListener("scroll", close, { passive: true, capture: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, { capture: true });
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const place = () => {
    const menu = menuRef.current;
    const button = buttonRef.current?.getBoundingClientRect();
    if (!menu || !button) return;
    const height = items.length * 44 + 14;
    const below = button.bottom + 6 + height <= window.innerHeight || button.top < height;
    menu.style.top = `${below ? button.bottom + 6 : button.top - height - 6}px`;
    menu.style.left = `${Math.min(window.innerWidth - WIDTH - 8, Math.max(8, button.right - WIDTH))}px`;
  };
  const row = (item: MenuAction) => `flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold transition disabled:opacity-40 ${item.danger ? "text-danger-700 hover:bg-danger-50" : "text-gray-700 hover:bg-gray-100"}`;
  const body = (item: MenuAction) => <><item.icon size={16} aria-hidden="true" className={`shrink-0 ${item.danger ? "" : "text-gray-500"}`} /><span className="min-w-0 flex-1">{item.label}</span>{Boolean(item.badge) && <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{item.badge}</span>}</>;

  return (
    <>
      <button ref={buttonRef} type="button" popoverTarget={id} aria-label={label} aria-expanded={open} className={className ?? "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"}>
        {children ?? <MoreHorizontal size={19} aria-hidden="true" />}
      </button>
      <div
        ref={menuRef} id={id} popover="auto"
        onBeforeToggle={(event) => { if (event.newState === "open") place(); }}
        onToggle={(event) => setOpen(event.newState === "open")}
        style={{ width: WIDTH }}
        className="fixed inset-auto m-0 rounded-xl border border-gray-200 bg-white p-1.5 text-inherit shadow-[0_12px_32px_-8px_rgb(16_24_40/.28)]"
      >
        {items.map((item) => item.href ? (
          <Link key={item.label} href={item.href} target={item.newTab ? "_blank" : undefined} onClick={() => menuRef.current?.hidePopover()} className={row(item)}>{body(item)}</Link>
        ) : (
          <button key={item.label} type="button" disabled={item.disabled} onClick={() => { menuRef.current?.hidePopover(); item.onSelect?.(); }} className={row(item)}>{body(item)}</button>
        ))}
      </div>
    </>
  );
}
