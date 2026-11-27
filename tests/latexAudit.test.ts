/**
 * Rà hiển thị LaTeX trên dữ liệu đề thật. Chỉ chạy khi có biến EXAM_DUMP trỏ tới
 * file do scripts/dump-exams-for-latex-audit.mjs tạo ra (npm run audit:latex).
 *
 * Điều kiện đạt: không trường nào của câu hỏi nào để lọt mã LaTeX ra màn hình.
 * Các chỗ bộ hiển thị phải tự sửa được in ra để sửa dần trong nguồn đề.
 */
import { readFileSync } from "node:fs";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { lintQuestion } from "@/utils/latexLint";
import { ITEMCH_SEPARATOR, type ParsedQuestion } from "@/utils/latexParser";
import { processLatexText } from "@/utils/textProcessor";

const dumpPath = process.env.EXAM_DUMP;

function leaked(src: string): string[] {
  const html = renderToStaticMarkup(createElement(Fragment, null, processLatexText(src)));
  let out = "";
  let i = 0;
  for (;;) {
    const k = html.indexOf('<span class="katex', i);
    if (k < 0) { out += html.slice(i); break; }
    out += html.slice(i, k);
    const re = /<span\b|<\/span>/g;
    re.lastIndex = k;
    let depth = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) { depth += m[0] === "</span>" ? -1 : 1; if (depth === 0) break; }
    i = m ? m.index + 7 : html.length;
  }
  const found: string[] = out.replace(/<[^>]+>/g, "").match(/\\[a-zA-Z]+\*?|\$/g) ?? [];
  if (html.includes("exam-math-raw")) found.push("công thức không dựng được");
  return found;
}

test.skipIf(!dumpPath)("mọi đề đang lưu đều hiển thị không lọt mã LaTeX", () => {
  const exams = JSON.parse(readFileSync(dumpPath!, "utf8")) as Array<{ id: string; title: string; questions: ParsedQuestion[] }>;
  const leaks: string[] = [];
  const notes = new Map<string, number>();
  let fields = 0;
  for (const exam of exams) {
    exam.questions.forEach((question, index) => {
      const texts = [question.questionText, ...(question.options ?? []), ...String(question.explanation ?? "").split(ITEMCH_SEPARATOR), ...(question.rubric ?? []).map((step) => step.text)];
      if (typeof question.correctAnswer === "string") texts.push(question.correctAnswer);
      for (const text of texts) {
        if (typeof text !== "string" || !text.trim()) continue;
        fields++;
        const found = leaked(text);
        if (found.length > 0) leaks.push(`${exam.title} [${exam.id}] câu ${index + 1}: ${found.slice(0, 5).join(" ")}`);
      }
      for (const issue of lintQuestion(question)) {
        const key = `${issue.level === "error" ? "LỖI" : "tự sửa"} · ${issue.message.replace(/\(.*\)$/, "").trim()}`;
        notes.set(key, (notes.get(key) ?? 0) + 1);
        if (issue.level === "error") console.log(`LỖI · ${exam.title} câu ${index + 1} · ${issue.where}: ${issue.message} ⟶ ${issue.snippet}`);
      }
    });
  }
  console.log(`Đã rà ${exams.length} đề, ${fields} trường nội dung.`);
  for (const [key, count] of [...notes].sort((a, b) => b[1] - a[1])) console.log(`  ${String(count).padStart(4)} × ${key}`);
  expect(leaks).toEqual([]);
});
