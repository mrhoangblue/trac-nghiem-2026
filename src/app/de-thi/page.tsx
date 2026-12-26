import type { Metadata } from "next";
import HomeContent from "@/components/home/HomeContent";

const title = "Kho đề luyện tập Toán THPT";
const description = "Đề ôn tập, kiểm tra và thi thử môn Toán lớp 10, 11, 12 cùng Thầy Hoàng Blue: làm bài tính giờ, xem lời giải từng bước.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/de-thi" }, openGraph: { title, description, url: "/de-thi", locale: "vi_VN", type: "website" } };

export default function LibraryPage() {
  return <HomeContent library heading={title} description={description} />;
}
