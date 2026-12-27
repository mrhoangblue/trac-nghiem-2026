import { GraduationCap, History, House, LibraryBig, type LucideIcon } from "lucide-react";

export interface StudentNavItem { href: string; label: string; icon: LucideIcon; match: (path: string) => boolean }

/** Bốn nơi học sinh hay vào, giống nhau ở thanh đáy điện thoại và thanh bên iPad, máy tính. */
export const STUDENT_NAV: StudentNavItem[] = [
  { href: "/", label: "Hôm nay", icon: House, match: (path) => path === "/" || path.startsWith("/student/cu") },
  { href: "/student/classes", label: "Lớp học", icon: GraduationCap, match: (path) => path.startsWith("/student/classes") },
  { href: "/de-thi", label: "Kho đề", icon: LibraryBig, match: (path) => path.startsWith("/de-thi") },
  { href: "/student/history", label: "Kết quả", icon: History, match: (path) => path.startsWith("/student/history") || path.startsWith("/student/review") || path.startsWith("/student/luyen-lai") },
];
