"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BellRing, Download, Smartphone, X } from "lucide-react";
import { useInstallApp } from "@/lib/installApp";
import { usePush } from "@/lib/usePush";

const HIDE_KEY = "install-card-hidden-at";
const HIDE_MS = 14 * 24 * 60 * 60 * 1000;
const subscribeNever = () => () => {};
const hiddenRecently = () => {
  try { return Date.now() - Number(window.localStorage.getItem(HIDE_KEY) ?? 0) < HIDE_MS; } catch { return false; }
};

/** Mời cài app, rồi khi đã cài thì mời bật thông báo. Đóng lại thì 14 ngày sau mới nhắc. */
export default function InstallCard() {
  const { standalone, canPrompt, install } = useInstallApp();
  const push = usePush();
  const stored = useSyncExternalStore(subscribeNever, hiddenRecently, () => true);
  const [closed, setClosed] = useState(false);
  const askPush = push.state === "off";
  if (stored || closed || (standalone && !askPush)) return null;

  const hide = () => {
    try { window.localStorage.setItem(HIDE_KEY, String(Date.now())); } catch { /* chỉ ẩn trong lần mở này */ }
    setClosed(true);
  };
  const Icon = standalone ? BellRing : Smartphone;
  const button = "edu-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60";

  return (
    <section aria-labelledby="install-card-title" className="relative rounded-3xl border border-indigo-200 bg-indigo-50/70 p-4 pr-14 sm:p-5 sm:pr-14">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-indigo-600 text-white"><Icon size={21} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="install-card-title" className="font-display text-base font-extrabold text-gray-900">{standalone ? "Bật thông báo" : "Cài app để mở nhanh hơn"}</h2>
          <p className="mt-0.5 text-sm leading-6 text-gray-600">{standalone ? "Biết ngay khi có bài mới, sắp hết hạn hoặc bài đã chấm xong." : "Bấm một lần trên màn hình chính là vào học, không cần gõ địa chỉ."}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {standalone
              ? <button type="button" disabled={push.busy} onClick={() => void push.enable()} className={button}>Bật thông báo</button>
              : canPrompt
                ? <button type="button" onClick={() => void install()} className={button}><Download size={16} aria-hidden="true" />Cài app</button>
                : <Link href="/cai-app" className={button}>Xem cách cài</Link>}
          </div>
          {push.hint && <p role="alert" className="mt-2 text-xs text-danger-700">{push.hint}</p>}
        </div>
      </div>
      <button type="button" onClick={hide} aria-label="Để sau" className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-xl text-gray-500 hover:bg-white"><X size={18} aria-hidden="true" /></button>
    </section>
  );
}
