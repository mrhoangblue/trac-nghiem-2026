import type { Metadata } from "next";
import HomeContent from "@/components/home/HomeContent";
export const metadata: Metadata = { alternates: { canonical: "/" } };
// Trang dựng sẵn: không đọc searchParams ở đây (sẽ buộc máy chủ dựng lại mỗi lần mở).
// Liên kết cũ /?grade=… được chuyển hướng trong next.config.ts.
export default function Home() {
  return <HomeContent />;
}
