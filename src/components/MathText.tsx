"use client";

import { processLatexText } from "@/utils/textProcessor";

/** Đoạn chữ có công thức $...$. Nạp bằng dynamic() ở trang chưa cần KaTeX ngay. */
export default function MathText({ text }: { text: string }) {
  return <>{processLatexText(text)}</>;
}
