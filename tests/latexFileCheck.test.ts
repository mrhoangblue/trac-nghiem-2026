/**
 * Rà file .tex đề online trước khi dán lên website (npm run check:latex -- <file.tex>…).
 * Chỉ chạy khi có biến EXAM_TEX (mảng JSON đường dẫn) do scripts/check-exam-latex.mjs đặt.
 * Dùng đúng bộ tách đề và bộ hiển thị của website nên kết quả khớp với trang thật.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { lintExamSource } from "@/utils/latexLint";
import { parseLatexExam } from "@/utils/latexParser";
import { shortAnswerProblem } from "@/utils/shortAnswerFit";
import { smartParseLatex } from "@/utils/smartParseLatex";

const files: string[] = process.env.EXAM_TEX ? JSON.parse(process.env.EXAM_TEX) : [];

test.skipIf(files.length === 0)("file đề online không còn LaTeX chưa chuẩn", () => {
  let total = 0;
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const { counts, part3 } = smartParseLatex(source, { essay: true });
    const reports = lintExamSource(source, { essay: true });
    const questionCount = counts.p1 + counts.p2 + counts.p3 + counts.p4;
    console.log(`│ ${file}`);
    console.log(`│   ${questionCount} câu: ${counts.p1} nhiều lựa chọn, ${counts.p2} đúng/sai, ${counts.p3} trả lời ngắn, ${counts.p4} tự luận`);
    if (questionCount === 0) { console.log("│   LỖI: không tìm thấy khối \\begin{ex}…\\end{ex} nào"); total++; }
    for (const report of reports) {
      for (const issue of report.issues) {
        total++;
        console.log(`│   ${issue.level === "error" ? "LỖI   " : "TỰ SỬA"} câu ${report.number} · ${issue.where}: ${issue.message}`);
        if (issue.snippet) console.log(`│          ${issue.snippet}`);
      }
    }
    let misfit = 0;
    parseLatexExam(part3).forEach((question, index) => {
      const problem = shortAnswerProblem(question.correctAnswer);
      if (!problem) return;
      total++; misfit++;
      console.log(`│   LỖI    Phần III câu ${index + 1} · đáp án "${question.correctAnswer ?? ""}": ${problem}. Đổi số liệu hoặc yêu cầu làm tròn, đổi đơn vị.`);
    });
    if (reports.length === 0 && misfit === 0 && questionCount > 0) console.log("│   ĐẠT: mọi câu hiển thị đúng như nguồn");
  }
  expect(total, "số chỗ chưa chuẩn").toBe(0);
});
