"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, History, House, UserRound } from "lucide-react";
import { useStudentView } from "@/lib/useStudentView";

const TABS = [
  { href: "/", label: "Hôm nay", icon: House, match: (path: string) => path === "/" || path.startsWith("/de-thi") },
  { href: "/student/classes", label: "Lớp học", icon: GraduationCap, match: (path: string) => path.startsWith("/student/classes") },
  { href: "/student/history", label: "Kết quả", icon: History, match: (path: string) => path.startsWith("/student/history") || path.startsWith("/student/review") },
  { href: "/tai-khoan", label: "Tài khoản", icon: UserRound, match: (path: string) => path === "/tai-khoan" },
];
const HIDDEN = ["/quiz/", "/admin", "/teacher", "/system", "/onboarding", "/join", "/phu-huynh", "/upload"];

/** Thanh điều hướng dưới cho học sinh trên điện thoại; ẩn khi đang làm bài. */
export default function MobileTabBar() {
  const pathname = usePathname();
  const { student } = useStudentView();
  if (!student || HIDDEN.some((prefix) => pathname.startsWith(prefix))) return null;
  return (
    <>
      <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 bg-[#0B0F2E] md:hidden" />
      <nav aria-label="Điều hướng nhanh" className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid h-16 grid-cols-4">
          {TABS.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <li key={href}>
                <Link href={href} aria-current={active ? "page" : undefined} className={`flex h-full flex-col items-center justify-center gap-1 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 ${active ? "text-indigo-700" : "text-gray-600"}`}>
                  <span className={`grid h-7 w-14 place-items-center rounded-full transition-colors ${active ? "bg-indigo-100" : ""}`}><Icon size={20} aria-hidden="true" /></span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
