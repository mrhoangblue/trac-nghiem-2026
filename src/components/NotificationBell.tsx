"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellRing, CheckCheck } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";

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

function ago(iso: string | null): string {
  if (!iso) return "";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} giờ trước`;
  return `${Math.round(minutes / 1440)} ngày trước`;
}

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Chuông thông báo trên thanh đầu trang: danh sách trong web và nút bật thông báo đẩy. */
export default function NotificationBell() {
  const { user } = useAuth();
  const router = useRouter();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [open, setOpen] = useState(false);
  const [push, setPush] = useState<"unknown" | "on" | "off" | "blocked" | "unsupported">("unknown");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushHint, setPushHint] = useState("");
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

  // Trạng thái thông báo đẩy của trình duyệt này.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      if (!pushSupported()) { setPush("unsupported"); return; }
      if (Notification.permission === "denied") { setPush("blocked"); return; }
      const registration = await navigator.serviceWorker.getRegistration("/sw.js").catch(() => undefined);
      const subscription = await registration?.pushManager.getSubscription().catch(() => null);
      if (!cancelled) setPush(subscription && Notification.permission === "granted" ? "on" : "off");
    })();
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const enablePush = async () => {
    if (!feed?.vapidPublicKey || !pushSupported()) return;
    setPushBusy(true);
    setPushHint("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setPush(permission === "denied" ? "blocked" : "off"); return; }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(feed.vapidPublicKey) });
      const saved = await call("/api/notifications/push", { method: "POST", body: JSON.stringify(subscription.toJSON()) });
      if (!saved) throw new Error("SAVE_FAILED");
      setPush("on");
    } catch {
      setPushHint("Chưa bật được thông báo đẩy trên trình duyệt này. Trên iPhone, hãy thêm trang vào Màn hình chính rồi thử lại.");
    } finally {
      setPushBusy(false);
    }
  };

  const disablePush = async () => {
    setPushBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await call("/api/notifications/push", { method: "DELETE", body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
      setPush("off");
    } finally {
      setPushBusy(false);
    }
  };

  const markAll = async () => {
    setFeed((state) => state ? { ...state, unread: 0, items: state.items.map((item) => ({ ...item, read: true })) } : state);
    await call("/api/notifications", { method: "PATCH", body: JSON.stringify({}) });
  };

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

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white/80 text-gray-600 shadow-sm transition hover:bg-brand-50 hover:text-brand-700">
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger-600 px-1 text-[11px] font-bold tabular-nums text-white ring-2 ring-white">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div role="dialog" aria-label="Thông báo" className="fixed inset-x-3 top-[4.5rem] z-40 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <p className="font-display font-extrabold text-gray-900">Thông báo</p>
            {unread > 0 && <button type="button" onClick={() => void markAll()} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><CheckCheck size={14} aria-hidden="true" />Đánh dấu đã đọc</button>}
          </div>

          {feed?.pushConfigured && push !== "unsupported" && push !== "unknown" && (
            <div className="border-b border-gray-100 bg-gray-50/70 px-4 py-2.5 text-xs text-gray-600">
              {push === "blocked" ? (
                <p>Trình duyệt đang chặn thông báo của trang. Mở cài đặt trang (biểu tượng ổ khoá) để cho phép lại.</p>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-1.5"><BellRing size={14} className="shrink-0" aria-hidden="true" />{push === "on" ? "Thiết bị này đang nhận thông báo đẩy." : "Nhận thông báo cả khi không mở trang."}</p>
                  <button type="button" disabled={pushBusy} onClick={() => void (push === "on" ? disablePush() : enablePush())}
                    className={`shrink-0 rounded-full px-3 py-1.5 font-semibold transition disabled:opacity-50 ${push === "on" ? "border border-gray-200 bg-white text-gray-700 hover:bg-gray-100" : "bg-brand-600 text-white hover:bg-brand-700"}`}>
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
            ) : feed.items.map((item) => (
              <li key={item.id} className="border-b border-gray-50 last:border-0">
                <button type="button" onClick={() => openItem(item)} className={`flex w-full gap-3 px-4 py-3 text-left transition hover:bg-brand-50/60 ${item.read ? "" : "bg-brand-50/40"}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? "bg-transparent" : "bg-brand-600"}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm leading-5 text-gray-900 ${item.read ? "font-medium" : "font-bold"}`}>{item.title}</span>
                    {item.body && <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-gray-600">{item.body}</span>}
                    <span className="mt-0.5 block text-[11px] text-gray-400">{ago(item.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
