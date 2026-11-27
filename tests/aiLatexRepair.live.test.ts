/**
 * Gọi AI thật để sửa vài câu mẫu. Tốn tiền nên chỉ chạy khi đặt RUN_AI_LIVE=1:
 *   RUN_AI_LIVE=1 node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/aiLatexRepair.live.test.ts
 */
import { expect, test } from "vitest";
import { repairLatexBlocks } from "@/lib/aiLatexRepair";
import { lintExamSource } from "@/utils/latexLint";

const R = String.raw;
const BLOCKS = [
  R`\begin{ex} Cho hàm số $y = \ds\frac{2x+1}{x-1}$. Tiệm cận đứng của đồ thị là \choice{$x = 1$}{\True $x=1$ \lenhrieng{(nhận)}}{$y = 2$}{$x = -1$} \loigiai{Vì \lim_{x\to 1^+} y = +\infty nên $x = 1$ là tiệm cận đứng. \KetLuan{Chọn B}}\end{ex}`,
  R`\begin{ex} Giải phương trình $x^2 - 3x + 2 = 0$. \shortans{2} \loigiai{Ta có $a_1^2^3$ sai cú pháp; nghiệm $x = 1$ hoặc $x = 2$ nên nghiệm lớn là $2$.}\end{ex}`,
];

test.skipIf(!process.env.RUN_AI_LIVE)("AI sửa được câu mẫu và bản sửa qua được kiểm tra", async () => {
  const requests = BLOCKS.map((latex, index) => ({ index: index + 1, latex, issues: lintExamSource(latex, { essay: true }).flatMap((report) => report.issues.map((issue) => `${issue.where}: ${issue.message}`)) }));
  expect(requests.every((request) => request.issues.length > 0)).toBe(true);
  const results = await repairLatexBlocks(requests);
  for (const result of results) console.log(`Câu ${result.index}: ${result.latex ?? `TỪ CHỐI — ${result.reason}`}`);
  expect(results).toHaveLength(BLOCKS.length);
  expect(results.filter((result) => result.latex).length).toBeGreaterThan(0);
}, 120_000);
