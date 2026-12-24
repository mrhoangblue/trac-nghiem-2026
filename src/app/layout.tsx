import { SITE_URL } from "@/lib/seo";
import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Plus_Jakarta_Sans, Geist_Mono, STIX_Two_Text } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import "katex/dist/katex.min.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import MobileTabBar from "@/components/student/MobileTabBar";
import Sidebar from "@/components/Sidebar";
import ChromeOnly from "@/components/ChromeOnly";
import BrowserWarning from "@/components/BrowserWarning";
import DevPanel from "@/components/DevPanel";
import { AuthProvider } from "@/lib/AuthContext";
import { StudentModeProvider } from "@/lib/StudentModeContext";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const stixTwoText = STIX_Two_Text({
  variable: "--font-stix-two-text",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Học Toán THPT cùng Thầy Hoàng Blue", template: "%s | Thầy Hoàng Blue" },
  description: "Học Toán lớp 10, 11, 12 cùng Thầy Hoàng Blue. Luyện đề, học theo lớp, xem lời giải và theo dõi tiến bộ để chuẩn bị cho kỳ thi tốt nghiệp THPT.",
  applicationName: "Toán Thầy Hoàng Blue",
  appleWebApp: { capable: true, title: "Toán Thầy Hoàng", statusBarStyle: "default" },
  icons: { icon: "/favicon.ico", apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
  openGraph: { siteName: "Toán Thầy Hoàng Blue", locale: "vi_VN", type: "website", title: "Học Toán THPT cùng Thầy Hoàng Blue", description: "Luyện đề, học theo lớp và theo dõi tiến bộ môn Toán THPT." },
};

export const viewport: Viewport = { themeColor: "#4F46E5", viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      data-scroll-behavior="smooth"
      className={`${beVietnam.variable} ${jakarta.variable} ${geistMono.variable} ${stixTwoText.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a href="#main-content" className="skip-link">Đến nội dung chính</a>
        <BrowserWarning>
        <AuthProvider>
          <StudentModeProvider>
          <ChromeOnly><Header /></ChromeOnly>
          <div className="flex flex-1 min-h-0">
            <ChromeOnly><Sidebar /></ChromeOnly>
            <main id="main-content" className="app-main flex-1 flex flex-col min-w-0">
              {children}
            </main>
          </div>
          <ChromeOnly><Footer /></ChromeOnly>
          <MobileTabBar />
          <DevPanel />
          </StudentModeProvider>
        </AuthProvider>
        </BrowserWarning>
        <Script
          id="browser-extension-hydration-guard"
          src="/browser-extension-hydration-guard.js"
          strategy="beforeInteractive"
        />
      </body>
    </html>
  );
}
