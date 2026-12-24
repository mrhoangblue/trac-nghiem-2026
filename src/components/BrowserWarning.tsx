"use client";

import { useState, useSyncExternalStore } from "react";
import { Compass } from "lucide-react";

/**
 * In-app browser patterns that break Firebase Google Auth popup.
 * Facebook (FBAN/FBAV/FB_IAB), Instagram, Zalo, Line.
 */
const IN_APP_RE = /\b(FBAN|FBAV|FB_IAB|Instagram|ZaloApp|Zalo|Line)\b/i;

// User agent không đổi trong phiên nên không cần lắng nghe gì.
const subscribeNever = () => () => {};

function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return IN_APP_RE.test(navigator.userAgent);
}

export default function BrowserWarning({
  children,
}: {
  children: React.ReactNode;
}) {
  // Máy chủ trả false để khớp SSR; trình duyệt đọc user agent thật.
  const detected = useSyncExternalStore(subscribeNever, isInAppBrowser, () => false);

  const [copied, setCopied] = useState(false);

  if (!detected) {
    return <>{children}</>;
  }

  const android = /Android/.test(navigator.userAgent)
    ? `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`
    : null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { /* trình duyệt chặn: vẫn còn hướng dẫn bên dưới */ }
  };

  // ── Full-screen blocking overlay ───────────────────────────────────────────
  return (
    <div
      className="fixed inset-0 z-[99999] flex flex-col items-center overflow-y-auto bg-white sm:justify-center"
      style={{ padding: "2rem" }}
    >
      <span className="mb-6 grid h-16 w-16 place-items-center rounded-2xl bg-amber-50 text-amber-700"><Compass size={30} aria-hidden="true" /></span>

      {/* Heading */}
      <h1
        className="text-2xl font-extrabold text-gray-900 text-center mb-3"
        style={{ lineHeight: 1.35 }}
      >
        Mở bằng Safari hoặc Chrome nhé
      </h1>

      <p className="mb-5 max-w-sm text-center text-base leading-relaxed text-gray-600">Google không cho đăng nhập bên trong Zalo, Facebook hay Messenger. Mở trang bằng trình duyệt của máy là vào học được ngay.</p>
      <div className="mb-6 flex w-full max-w-sm flex-col gap-2">
        {android && <a href={android} className="edu-btn inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-semibold text-white">Mở bằng Chrome</a>}
        <button type="button" onClick={() => void copy()} className="min-h-12 rounded-xl border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-800">{copied ? "Đã sao chép, dán vào Safari hoặc Chrome" : "Sao chép địa chỉ trang"}</button>
      </div>

      {/* Steps */}
      <div className="w-full max-w-sm bg-gray-50 border border-gray-200 rounded-2xl p-5 space-y-4">
        <p className="text-sm font-extrabold text-gray-700 uppercase tracking-wide">
          Hướng dẫn mở bằng trình duyệt ngoài:
        </p>

        <div className="flex items-start gap-3">
          <span className="w-7 h-7 rounded-full bg-brand-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
            1
          </span>
          <p className="text-sm text-gray-700 leading-relaxed">
            Bấm vào biểu tượng{" "}
            <span className="font-bold">ba chấm</span> hoặc{" "}
            <span className="font-bold">nút chia sẻ</span> ở góc phải màn
            hình.
          </p>
        </div>

        <div className="flex items-start gap-3">
          <span className="w-7 h-7 rounded-full bg-brand-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
            2
          </span>
          <p className="text-sm text-gray-700 leading-relaxed">
            Chọn{" "}
            <span className="font-bold text-brand-600">
              &ldquo;Mở bằng trình duyệt&rdquo;
            </span>{" "}
            hoặc{" "}
            <span className="font-bold text-brand-600">
              &ldquo;Open in Safari / Chrome&rdquo;
            </span>
            .
          </p>
        </div>

        <div className="flex items-start gap-3">
          <span className="w-7 h-7 rounded-full bg-brand-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
            3
          </span>
          <p className="text-sm text-gray-700 leading-relaxed">
            Trang web sẽ mở lại bình thường trong trình duyệt đã cài sẵn trên
            máy của bạn.
          </p>
        </div>
      </div>

    </div>
  );
}
