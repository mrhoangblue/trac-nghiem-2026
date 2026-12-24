import { expect, test } from "vitest";
import { findUnclassifiedQuestions, resolveUnclassified } from "@/utils/unclassifiedQuestions";
import { smartParseLatex } from "@/utils/smartParseLatex";

const src = [
  "\\begin{ex}\nChọn đáp án.\n\\choice{\\True 1}{2}{3}{4}\n\\end{ex}",
  "% \\begin{ex} bỏ \\shortans{} \\end{ex}",
  "\\begin{ex}\nChứng minh $a^2 \\ge 0$.\n\n\\shortans{}\n\\end{ex}",
  "\\begin{ex}\nTính $1+1$.\n\\shortans[00]{ }\n\\end{ex}",
  "\\begin{ex}\nTính $2+1$.\n\\shortans{$3$}\n\\end{ex}",
].join("\n\n");

test("chỉ nêu câu có \\shortans rỗng, bỏ qua dòng chú thích", () => {
  const found = findUnclassifiedQuestions(src);
  expect(found.map((item) => item.number)).toEqual([2, 3]);
  expect(found[0].excerpt).toContain("Chứng minh");
});
test("chọn Tự luận cho một câu thì chỉ câu đó đổi phần", () => {
  const next = resolveUnclassified(src, [2], { type: "essay" });
  expect(smartParseLatex(next, { essay: true }).counts).toMatchObject({ p1: 1, p3: 2, p4: 1 });
  expect(findUnclassifiedQuestions(next).map((item) => item.number)).toEqual([3]);
});
test("điền đáp án trả lời ngắn, ký hiệu $ giữ nguyên", () => {
  const next = resolveUnclassified(src, [3], { type: "short_answer", answer: "$2$&" });
  expect(next).toContain("\\shortans[00]{$2$&}");
  expect(findUnclassifiedQuestions(next).map((item) => item.number)).toEqual([2]);
});
test("đổi tất cả một lần", () => {
  expect(findUnclassifiedQuestions(resolveUnclassified(src, [2, 3], { type: "essay" }))).toEqual([]);
});
test("đáp án làm lệch ngoặc thì không ghi vào nguồn", () => {
  expect(resolveUnclassified(src, [3], { type: "short_answer", answer: "2}" })).toBe(src);
});
