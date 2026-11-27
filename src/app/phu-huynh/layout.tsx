import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Báo cáo học tập",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ParentReportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
