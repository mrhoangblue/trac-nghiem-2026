import type { Metadata } from "next";
import InstallGuide from "@/components/student/InstallGuide";

export const metadata: Metadata = {
  title: "Cài app vào điện thoại và máy tính",
  description: "Cách đưa trang học Toán của Thầy Hoàng Blue ra màn hình chính trên iPhone, Android và máy tính.",
  alternates: { canonical: "/cai-app" },
};

export default function InstallPage() {
  return <InstallGuide />;
}
