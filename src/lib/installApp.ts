"use client";

import { useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallPlatform = "ios" | "android" | "desktop";

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  // Chrome/Edge chỉ bắn sự kiện này một lần lúc mở trang nên phải giữ lại ngay.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => { installed = true; promptEvent = null; emit(); });
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function detectPlatform(): InstallPlatform {
  const agent = navigator.userAgent;
  // iPad đời mới tự nhận là máy Mac, chỉ khác ở màn hình cảm ứng.
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(agent) ? "android" : "desktop";
}

/** Trạng thái cài app: đã mở dưới dạng app chưa, có cài một chạm được không, đang dùng máy gì. */
export function useInstallApp() {
  const standalone = useSyncExternalStore(subscribe, () => installed || isStandalone(), () => true);
  const canPrompt = useSyncExternalStore(subscribe, () => promptEvent !== null, () => false);
  const platform = useSyncExternalStore(subscribe, detectPlatform, () => "desktop" as InstallPlatform);
  const install = async () => {
    const event = promptEvent;
    if (!event) return false;
    promptEvent = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    emit();
    return outcome === "accepted";
  };
  return { standalone, canPrompt, platform, install };
}
