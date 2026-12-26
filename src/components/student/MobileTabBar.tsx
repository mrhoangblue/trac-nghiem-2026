"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STUDENT_NAV } from "@/components/student/studentNav";
import { useStudentView } from "@/lib/useStudentView";

const HIDDEN = ["/quiz/", "/admin", "/teacher", "/system", "/onboarding", "/join", "/phu-huynh", "/upload"];

/** Thanh điều hướng dưới cho học sinh trên điện thoại; ẩn khi đang làm bài. */
export default function MobileTabBar() {
  const pathname = usePathname();
  const { student } = useStudentView();
  if (!student || HIDDEN.some((prefix) => pathname.startsWith(prefix))) return null;
  return (
    <>
      <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 bg-white md:hidden" />
      <nav aria-label="Điều hướng nhanh" className="site-tabbar fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid h-16 grid-cols-4">
          {STUDENT_NAV.map(({ href, label, icon: Icon, match }) => {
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
