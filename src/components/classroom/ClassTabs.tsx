"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import ActionMenu from "@/components/ActionMenu";

export interface ClassTab {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Số việc cần chú ý trong tab (bài chưa làm, yêu cầu chờ duyệt…); ẩn khi 0. */
  badge?: number;
  content: ReactNode;
}

// Tab đang mở nằm trên URL (?tab=…): tải lại trang, quay lại từ bài thi hay gửi
// link cho học sinh đều mở đúng tab.
const TAB_EVENT = "class-tab-change";

function subscribeTab(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(TAB_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(TAB_EVENT, onChange);
  };
}
const readTab = () => new URLSearchParams(window.location.search).get("tab");

/** Tham số phụ trên URL của lớp, ví dụ ?bai= để mở đúng bài tập. */
export function useClassTabParam(name: string): string | null {
  return useSyncExternalStore(subscribeTab, () => new URLSearchParams(window.location.search).get(name), () => null);
}

/** Chuyển tab từ nơi khác trong trang (ví dụ nút "Xem tất cả" ở Tổng quan); `bai` mở sẵn một bài tập. */
export function selectClassTab(id: string, bai?: string) {
  const url = new URL(window.location.href);
  if (url.searchParams.get("tab") === id && url.searchParams.get("bai") === (bai ?? null)) return;
  // Rời tab đầu thì thêm một bước lịch sử: bấm Lùi trên điện thoại về tab đầu chứ
  // không văng khỏi lớp. Đổi giữa các tab sau đó không chất thêm bước.
  const first = !url.searchParams.has("tab");
  url.searchParams.set("tab", id);
  if (bai) url.searchParams.set("bai", bai);
  else url.searchParams.delete("bai");
  if (first) window.history.pushState(null, "", url);
  else window.history.replaceState(window.history.state, "", url);
  window.dispatchEvent(new Event(TAB_EVENT));
}

const cell = "relative inline-flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-xl px-0 py-1.5 text-xs font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 max-[379px]:tracking-tighter";
// Ít tab thì nằm ngang từ máy tính bảng; nhiều tab chỉ nằm ngang khi thanh thật sự đủ rộng (menu trái có thể đang mở).
const roomy = "sm:flex-row sm:gap-2 sm:px-3 sm:text-sm";
const crowded = "@min-[52rem]:flex-row @min-[52rem]:gap-2 @min-[52rem]:px-2 @min-[52rem]:text-sm";
const on = "bg-brand-100 text-brand-900";
const off = "text-gray-600 hover:bg-gray-50 hover:text-gray-900";

/** Panels mount on first visit and stay mounted so switching tabs preserves drafts. */
export default function ClassTabs({ tabs, label }: { tabs: ClassTab[]; label: string }) {
  const prefix = useId();
  const urlTab = useSyncExternalStore(subscribeTab, readTab, () => null);
  const active = tabs.some((tab) => tab.id === urlTab) ? urlTab! : tabs[0].id;
  const [visited, setVisited] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  // Điện thoại chỉ đủ chỗ cho 5 ô: nhiều tab hơn (giáo viên) thì ô cuối là "Thêm", không tab nào bị khuất.
  const inBar = tabs.length <= 5 ? tabs.length : 4;
  const extra = tabs.slice(inBar);
  const extraActive = extra.find((tab) => tab.id === active);
  const extraBadge = extra.reduce((sum, tab) => sum + (tab.badge ?? 0), 0);
  const mounted = new Set([...visited, active]);

  // Tab vừa chọn luôn nằm trong vùng nhìn thấy của thanh cuộn ngang trên điện thoại.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-tab="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  const select = (id: string) => {
    setVisited((current) => current.includes(active) ? current : [...current, active]);
    selectClassTab(id);
  };

  return <div className="min-w-0 space-y-5">
    <div className="sticky top-[4.5rem] z-20 -mx-4 px-4 sm:mx-0 sm:px-0">
      <div className="@container">
      <div className="flex rounded-2xl border border-gray-200 bg-white/90 p-1.5 shadow-[var(--shadow-soft)] backdrop-blur-xl max-[379px]:px-1">
        <div ref={listRef} role="tablist" aria-label={label} className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto max-[379px]:gap-0" style={extra.length ? { flexGrow: inBar } : undefined}>
          {tabs.map((tab, index) => {
            const selected = active === tab.id;
            const Icon = tab.icon;
            return <button key={tab.id} data-tab={tab.id} type="button" role="tab" id={`${prefix}-${tab.id}`} aria-controls={`${prefix}-${tab.id}-panel`} aria-selected={selected} tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)} onKeyDown={(event) => {
                const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
                if (next < 0) return;
                event.preventDefault(); select(tabs[next].id); document.getElementById(`${prefix}-${tabs[next].id}`)?.focus();
              }} className={`${cell} ${extra.length ? crowded : roomy} ${index >= inBar ? "max-sm:hidden" : ""} sm:flex-1 ${selected ? on : off}`}>
              <Icon size={17} aria-hidden="true" className={`shrink-0 ${selected ? "text-brand-700" : "text-gray-500"}`} />
              {tab.label}
              {Boolean(tab.badge) && <span className={`absolute right-1 top-1 min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none tabular-nums ${extra.length ? "@min-[52rem]:static" : "sm:static"} ${selected ? "bg-brand-700 text-white" : "bg-danger-600 text-white"}`} aria-label={`${tab.badge} mục cần chú ý`}>{tab.badge}</span>}
            </button>;
          })}
        </div>
        {extra.length > 0 && (
          <div className="ml-1 flex min-w-0 flex-1 sm:hidden max-[379px]:ml-0">
            <ActionMenu label={extraActive ? `Đang mở ${extraActive.label}, chọn mục khác` : "Mục khác của lớp"} className={`${cell} ${roomy} w-full ${extraActive ? on : off}`} items={extra.map((tab) => ({ label: tab.label, icon: tab.icon, badge: tab.badge, onSelect: () => select(tab.id) }))}>
              {extraActive ? <extraActive.icon size={17} aria-hidden="true" className="shrink-0" /> : <MoreHorizontal size={17} aria-hidden="true" className="shrink-0 text-gray-500" />}
              {extraActive?.label ?? "Thêm"}
              {extraBadge > 0 && !extraActive && <span className="absolute right-1 top-1 min-w-5 rounded-full bg-danger-600 px-1.5 py-0.5 text-center text-[11px] font-bold leading-none tabular-nums text-white">{extraBadge}</span>}
            </ActionMenu>
          </div>
        )}
      </div>
      </div>
    </div>
    {tabs.map((tab) => <div key={tab.id} role="tabpanel" id={`${prefix}-${tab.id}-panel`} aria-labelledby={`${prefix}-${tab.id}`} hidden={active !== tab.id} tabIndex={0} className="min-w-0 focus-visible:outline-brand-600">{mounted.has(tab.id) ? tab.content : null}</div>)}
  </div>;
}
