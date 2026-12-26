"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRound } from "lucide-react";
import { STUDENT_NAV, type StudentNavItem } from "@/components/student/studentNav";

const ACCOUNT: StudentNavItem = { href: "/tai-khoan", label: "Tài khoản", icon: UserRound, match: (path) => path === "/tai-khoan" || path === "/cai-app" };

/** iPad và laptop nhỏ: cột hẹp, biểu tượng kèm chữ. Màn từ 1280px: cột rộng hơn, một dòng mỗi mục. */
export default function StudentSidebar() {
  const pathname = usePathname();
  const link = ({ href, label, icon: Icon, match }: StudentNavItem) => {
    const active = match(pathname);
    return (
      <Link key={href} href={href} aria-current={active ? "page" : undefined}
        className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-xs font-semibold transition-colors xl:min-h-12 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[15px] ${active ? "bg-indigo-100 text-indigo-800" : "text-gray-700 hover:bg-white hover:text-gray-900"}`}>
        <Icon size={21} className="shrink-0" aria-hidden="true" />{label}
      </Link>
    );
  };
  return (
    <aside className="site-sidebar sticky top-16 hidden h-[calc(100dvh-4rem)] w-[5.5rem] shrink-0 flex-col md:flex xl:w-56">
      <nav aria-label="Menu chính" className="no-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2 xl:p-3">
        {STUDENT_NAV.map(link)}
        <span className="flex-1" />
        {link(ACCOUNT)}
      </nav>
    </aside>
  );
}
