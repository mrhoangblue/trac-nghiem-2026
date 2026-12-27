import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseLatexExam } from "@/utils/latexParser";
import type { CauHoi } from "@/components/toPhieu/CauDe";
import ThuLamGiay from "@/components/toPhieu/ThuLamGiay";

export const metadata: Metadata = { title: "Bản thử: nhìn đề, tô phiếu", robots: { index: false } };

/** BẢN THỬ, chỉ chạy trên máy: đề đọc từ file mẫu, không đọc/ghi Firestore, không nộp bài. ?tuto=1 để bắt tự tô. */
export default async function Page({ searchParams }: { searchParams: Promise<{ tuto?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { tuto } = await searchParams;
  const latex = readFileSync(join(process.cwd(), "src/lib/toPhieu/de-mau.tex"), "utf8");
  // Không gửi đáp án và lời giải xuống trình duyệt.
  const cau: CauHoi[] = parseLatexExam(latex).map((q) => ({
    id: q.id, type: q.type, questionText: q.questionText, options: q.options,
    ...(q.tikzCode ? { tikzImageUrl: `/phieu/de-mau/h${q.id}.svg` } : {}),
  }));
  return <ThuLamGiay tieuDe="Đề rèn luyện cuối HK1 – Toán 12" cau={cau} tuTo={tuto === "1"} />;
}
