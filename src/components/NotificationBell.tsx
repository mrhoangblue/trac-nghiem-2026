"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BellRing, CheckCheck, CheckCircle2, ClipboardList, FileQuestion, Hourglass, Megaphone, MessagesSquare, UserPlus, type LucideIcon } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { usePush } from "@/lib/usePush";
import { feedSections, isPageOfNotice } from "@/utils/notificationFeed";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  url: string;
  read: boolean;
  createdAt: string | null;
}

interface Feed {
  items: NotificationItem[];
  unread: number;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
}

const POLL_MS = 60_000;

const TYPE_META: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  exam_new: { label: "Bài thi", icon: FileQuestion, tone: "bg-indigo-50 text-indigo-600" },
  assignment_new: { label: "Bài tập", icon: ClipboardList, tone: "bg-amber-50 text-amber-700" },
  assignment_due: { label: "Sắp hết hạn", icon: Hourglass, tone: "bg-rose-50 text-rose-600" },
  exam_graded: { label: "Đã có điểm", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
  assignment_graded: { label: "Đã có điểm", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
  lesson_question: { label: "Hỏi bài", icon: MessagesSquare, tone: "bg-sky-50 text-sky-700" },
  lesson_reply: { label: "Trả lời", icon: MessagesSquare, tone: "bg-sky-50 text-sky-700" },
  announcement: { label: "Tin của lớp", icon: Megaphone, tone: "bg-violet-50 text-violet-700" },
  join_request: { label: "Vào lớp", icon: UserPlus, tone: "bg-gray-100 text-gray-600" },
  join_approved: { label: "Vào lớp", icon: UserPlus, tone: "bg-gray-100 text-gray-600" },
  assignment_submitted: { label: "Bài nộp", icon: ClipboardList, tone: "bg-amber-50 text-amber-700" },
  essay_review_needed: { label: "Chờ chấm", icon: ClipboardList, tone: "bg-amber-50 text-amber-700" },
};
const FALLBACK_META = { label: "Thông báo", icon: Bell, tone: "bg-gray-100 text-gray-600" };
/** Nhóm nào cũng chỉ hiện vài dòng đầu, để thấy được nhóm dưới mà không phải kéo dài. */
const SHOW_FIRST = 4;

function ago(iso: string | null): string {
  if (!iso) return "";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} giờ trước`;
  return `${Math.round(minutes / 1440)} ngày trước`;
}

/** Chuông thông báo trên thanh đầu trang: danh sách trong web và nút bật thông báo đẩy. */
export default function NotificationBell() {
  const { user } = useAuth();
  const router = useRouter();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]);
  const pathname = usePathname();
  const { state: push, busy: pushBusy, hint: pushHint, enable: enablePush, disable: disablePush } = usePush();
  const box = useRef<HTMLDivElement>(null);

  const call = useCallback(async (url: string, init: RequestInit = {}) => {
    if (!user) return null;
    const response = await fetch(url, { ...init, cache: "no-store", headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${await user.getIdToken()}` } });
    return response.ok ? response.json().catch(() => null) : null;
  }, [user]);

  const refresh = useCallback(async () => {
    const payload = await call("/api/notifications").catch(() => null) as Feed | null;
    if (payload) setFeed(payload);
  }, [call]);

  useEffect(() => {
    if (!user) return;
    const first = window.setTimeout(() => void refresh(), 0);
    const tick = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [refresh, user]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const markAll = async () => {
    setFeed((state) => state ? { ...state, unread: 0, items: state.items.map((item) => ({ ...item, read: true })) } : state);
    await call("/api/notifications", { method: "PATCH", body: JSON.stringify({}) });
  };

  const markRead = useCallback(async (ids: string[]) => {
    await call("/api/notifications", { method: "PATCH", body: JSON.stringify({ ids }) });
    setFeed((state) => state ? { ...state, unread: Math.max(0, state.unread - state.items.filter((item) => !item.read && ids.includes(item.id)).length), items: state.items.map((item) => ids.includes(item.id) ? { ...item, read: true } : item) } : state);
  }, [call]);

  // Đang mở đúng trang mà thông báo dẫn tới thì coi như đã đọc, dù em vào bằng đường khác.
  useEffect(() => {
    const ids = (feed?.items ?? []).filter((item) => !item.read && isPageOfNotice(item.url, pathname, window.location.search)).map((item) => item.id);
    if (ids.length === 0) return;
    const timer = window.setTimeout(() => void markRead(ids).catch(() => undefined), 0);
    return () => window.clearTimeout(timer);
  }, [feed, pathname, markRead]);

  const openItem = (item: NotificationItem) => {
    setOpen(false);
    if (!item.read) {
      setFeed((state) => state ? { ...state, unread: Math.max(0, state.unread - 1), items: state.items.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry) } : state);
      void call("/api/notifications", { method: "PATCH", body: JSON.stringify({ id: item.id }) });
    }
    router.push(item.url);
  };

  if (!user) return null;
  const unread = feed?.unread ?? 0;
  const sections = feedSections(feed?.items ?? []);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"}
        className="relative flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white/80 text-gray-600 shadow-sm transition hover:bg-brand-50 hover:text-brand-700">
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger-600 px-1 text-[11px] font-bold tabular-nums text-white ring-2 ring-white">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div role="dialog" aria-label="Thông báo" className="fixed inset-x-3 top-[4.5rem] z-40 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <p className="font-display font-extrabold text-gray-900">Thông báo</p>
            {unread > 0 && <button type="button" onClick={() => void markAll()} className="-my-2 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline"><CheckCheck size={15} aria-hidden="true" />Đánh dấu đã đọc</button>}
          </div>

          {feed?.pushConfigured && push !== "unsupported" && push !== "unknown" && (
            <div className="border-b border-gray-100 bg-gray-50/70 px-4 py-2.5 text-xs text-gray-600">
              {push === "blocked" ? (
                <p>Trình duyệt đang chặn thông báo của trang. Mở cài đặt trang (biểu tượng ổ khoá) để cho phép lại.</p>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-1.5"><BellRing size={14} className="shrink-0" aria-hidden="true" />{push === "on" ? "Thiết bị này đang nhận thông báo đẩy." : "Nhận thông báo cả khi không mở trang."}</p>
                  <button type="button" disabled={pushBusy} onClick={() => void (push === "on" ? disablePush() : enablePush())}
                    className={`min-h-11 shrink-0 rounded-full px-4 font-semibold transition disabled:opacity-50 ${push === "on" ? "border border-gray-200 bg-white text-gray-700 hover:bg-gray-100" : "bg-brand-600 text-white hover:bg-brand-700"}`}>
                    {push === "on" ? "Tắt" : "Bật"}
                  </button>
                </div>
              )}
              {pushHint && <p role="alert" className="mt-1.5 text-danger-700">{pushHint}</p>}
            </div>
          )}

          <ul className="max-h-[min(60vh,26rem)] overflow-y-auto">
            {!feed ? (
              <li className="px-4 py-10 text-center text-sm text-gray-500">Đang tải…</li>
            ) : feed.items.length === 0 ? (
              <li className="px-4 py-10 text-center text-sm text-gray-500">Chưa có thông báo nào.</li>
            ) : sections.map((section) => (
              <li key={section.key}>
                <p className="sticky top-0 z-10 bg-gray-50 px-4 py-1.5 text-[13px] font-bold text-gray-700">{section.title} <span className="font-semibold tabular-nums text-gray-500">{section.items.length}</span></p>
                <ul>{(expanded.includes(section.key) ? section.items : section.items.slice(0, SHOW_FIRST)).map((item) => {
                  const meta = TYPE_META[item.type] ?? FALLBACK_META;
                  return (
                    <li key={item.id} className="border-b border-gray-50 last:border-0">
                      <button type="button" onClick={() => openItem(item)} className={`flex w-full gap-3 px-4 py-3 text-left transition hover:bg-brand-50/60 ${item.read ? "" : "bg-brand-50/40"}`}>
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.tone}`}><meta.icon size={17} aria-hidden="true" /></span>
                        <span className="min-w-0 flex-1">
                          <span className={`line-clamp-2 text-sm leading-5 text-gray-900 ${item.read ? "font-medium" : "font-bold"}`}>{item.title}</span>
                          {item.body && <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-gray-600">{item.body}</span>}
                          <span className="mt-0.5 block text-xs text-gray-600">{meta.label} · {ago(item.createdAt)}</span>
                        </span>
                        {!item.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="Chưa đọc" />}
                      </button>
                    </li>
                  );
                })}</ul>
                {section.items.length > SHOW_FIRST && !expanded.includes(section.key) && (
                  <button type="button" onClick={() => setExpanded((keys) => [...keys, section.key])} className="min-h-11 w-full border-b border-gray-100 px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50/60">Xem thêm {section.items.length - SHOW_FIRST} thông báo</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
