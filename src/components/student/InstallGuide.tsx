"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download } from "lucide-react";
import { useInstallApp, type InstallPlatform } from "@/lib/installApp";

const GUIDES: Record<InstallPlatform, { label: string; browser: string; steps: string[]; note: string }> = {
  ios: {
    label: "iPhone, iPad",
    browser: "Mở trang này bằng Safari",
    steps: [
      "Bấm nút Chia sẻ (hình vuông có mũi tên đi lên). Nếu không thấy, bấm dấu ba chấm trước.",
      "Kéo xuống và chọn “Thêm vào MH chính”.",
      "Nếu có dòng “Mở dưới dạng ứng dụng web” thì để bật, rồi bấm “Thêm”.",
      "Mở app từ màn hình chính và đăng nhập lại một lần.",
    ],
    note: "Trên iPhone, thông báo chỉ hoạt động sau khi cài app. Mở app rồi bấm “Bật thông báo”.",
  },
  android: {
    label: "Android",
    browser: "Mở trang này bằng Chrome",
    steps: [
      "Bấm dấu ba chấm ở góc trên bên phải.",
      "Chọn “Thêm vào màn hình chính” hoặc “Cài đặt ứng dụng”.",
      "Bấm “Cài đặt” để xác nhận.",
    ],
    note: "Máy Samsung dùng trình duyệt Samsung Internet cũng có mục tương tự trong menu.",
  },
  desktop: {
    label: "Máy tính",
    browser: "Mở trang này bằng Chrome hoặc Edge",
    steps: [
      "Nhìn bên phải thanh địa chỉ, bấm biểu tượng cài đặt (màn hình có mũi tên xuống).",
      "Không thấy biểu tượng? Trong Chrome: dấu ba chấm, “Truyền, lưu và chia sẻ”, “Cài đặt trang dưới dạng ứng dụng”. Trong Edge: dấu ba chấm, “Ứng dụng”, “Cài đặt trang này dưới dạng ứng dụng”.",
      "Bấm “Cài đặt”. App nằm trên màn hình nền hoặc trong menu ứng dụng.",
    ],
    note: "Máy Mac dùng Safari: vào menu Tệp, chọn “Thêm vào Dock”.",
  },
};
const ORDER: InstallPlatform[] = ["ios", "android", "desktop"];

export default function InstallGuide() {
  const { platform, canPrompt, install, standalone } = useInstallApp();
  const [picked, setPicked] = useState<InstallPlatform | null>(null);
  const current = picked ?? platform;
  const guide = GUIDES[current];

  return (
    <div className="workspace-page mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-gray-900">Cài app vào máy</h1>
      <p className="mt-2 text-base leading-7 text-gray-600">Mở thẳng từ màn hình chính như một ứng dụng. Không tốn dung lượng tải, không cần App Store hay CH Play.</p>

      {canPrompt && (
        <button type="button" onClick={() => void install()} className="edu-btn mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-6 text-base font-semibold text-white sm:w-auto"><Download size={19} aria-hidden="true" />Cài ngay trên máy này</button>
      )}
      {standalone && <p className="mt-6 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"><CheckCircle2 size={18} aria-hidden="true" />Máy này đã cài app.</p>}

      <div role="group" aria-label="Chọn loại máy" className="mt-7 grid grid-cols-3 gap-1 rounded-2xl border border-gray-200 bg-white p-1.5">
        {ORDER.map((key) => (
          <button key={key} type="button" aria-pressed={current === key} onClick={() => setPicked(key)} className={`min-h-11 rounded-xl px-2 text-sm font-semibold transition ${current === key ? "bg-indigo-600 text-white" : "text-gray-700 hover:bg-gray-100"}`}>{GUIDES[key].label}</button>
        ))}
      </div>

      <section aria-live="polite" className="mt-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-[var(--shadow-soft)] sm:p-7">
        <h2 className="font-display text-lg font-extrabold text-gray-900">{guide.browser}</h2>
        <ol className="mt-4 space-y-4">
          {guide.steps.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-extrabold text-indigo-800">{index + 1}</span>
              <p className="pt-0.5 text-base leading-7 text-gray-800">{step}</p>
            </li>
          ))}
        </ol>
        <p className="mt-5 border-t border-gray-100 pt-4 text-sm leading-6 text-gray-600">{guide.note}</p>
      </section>
      <p className="mt-5 text-sm leading-6 text-gray-600">Đang mở trong Zalo, Facebook hay Messenger thì chưa cài được. Hãy mở trang bằng Safari hoặc Chrome trước.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl border border-gray-200 bg-white px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50">Về trang chủ</Link>
    </div>
  );
}
