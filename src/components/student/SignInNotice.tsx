"use client";

import Link from "next/link";
import StateIcon from "@/components/StateIcon";
import { useAuth } from "@/lib/AuthContext";

/** Trang cần đăng nhập: đăng nhập ngay tại đây, xong là thấy đúng trang đang mở. */
export default function SignInNotice({ children }: { children: React.ReactNode }) {
  const { login } = useAuth();
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <StateIcon icon="lock" className="mb-6" />
      <h1 className="font-display text-2xl font-extrabold text-gray-900">Cần đăng nhập</h1>
      <p className="mt-2 text-base text-gray-600">{children}</p>
      <button type="button" onClick={login} className="edu-btn mt-7 inline-flex min-h-12 items-center rounded-xl px-7 font-semibold text-white">Đăng nhập bằng Google</button>
      <p className="mt-2"><Link href="/" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-gray-700 hover:text-brand-700">Về trang chủ</Link></p>
    </div>
  );
}
