"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthContext";

const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const CHANGED = "push-state-changed";

export type PushState = "unknown" | "on" | "off" | "blocked" | "unsupported";

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

const supported = () => Boolean(VAPID_KEY) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function currentState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration("/sw.js").catch(() => undefined);
  const subscription = await registration?.pushManager.getSubscription().catch(() => null);
  return subscription && Notification.permission === "granted" ? "on" : "off";
}

/** Bật/tắt thông báo đẩy cho thiết bị này; mọi nơi dùng hook thấy cùng một trạng thái. */
export function usePush() {
  const { user } = useAuth();
  const [state, setState] = useState<PushState>("unknown");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const sync = () => void currentState().then((next) => { if (!cancelled) setState(next); });
    sync();
    window.addEventListener(CHANGED, sync);
    return () => { cancelled = true; window.removeEventListener(CHANGED, sync); };
  }, [user]);

  const save = useCallback(async (method: "POST" | "DELETE", body: unknown) => {
    const response = await fetch("/api/notifications/push", {
      method, cache: "no-store", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user!.getIdToken()}` },
    });
    if (!response.ok) throw new Error("SAVE_FAILED");
  }, [user]);

  const enable = async () => {
    if (!user || !supported()) return;
    setBusy(true);
    setHint("");
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        const registration = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription()
          ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY) });
        await save("POST", subscription.toJSON());
      }
      window.dispatchEvent(new Event(CHANGED));
    } catch {
      setHint("Chưa bật được thông báo trên trình duyệt này. Trên iPhone, hãy cài app vào Màn hình chính rồi thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (!user) return;
    setBusy(true);
    setHint("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await save("DELETE", { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      window.dispatchEvent(new Event(CHANGED));
    } catch {
      setHint("Chưa tắt được, kiểm tra mạng rồi thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return { state, busy, hint, enable, disable };
}
