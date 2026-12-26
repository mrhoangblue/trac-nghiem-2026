import type { Metadata } from "next";
import Link from "next/link";
import StateIcon from "@/components/StateIcon";

export const metadata: Metadata = { title: "Không tìm thấy trang" };

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 py-16 text-center">
      <StateIcon icon="inbox" tone="muted" className="mb-5" />
      <h1 className="font-display text-2xl font-extrabold text-gray-900">Không tìm thấy trang này</h1>
      <p className="mt-2 text-base leading-7 text-gray-600">Đường dẫn có thể đã đổi hoặc bị gõ thiếu.</p>
      <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
        <Link href="/" className="edu-btn inline-flex min-h-12 items-center justify-center rounded-xl px-6 text-sm font-semibold text-white">Về trang Hôm nay</Link>
        <Link href="/student/classes" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-gray-200 bg-white px-6 text-sm font-semibold text-gray-700">Lớp học của em</Link>
      </div>
    </div>
  );
}
