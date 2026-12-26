import { describe, expect, test } from "vitest";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { lintLatexText, processLatexText } from "@/utils/textProcessor";
import { parseLatexExam } from "@/utils/latexParser";
import { lintExamSource } from "@/utils/latexLint";

/** Bỏ mọi khối KaTeX đã dựng, chỉ giữ phần chữ người đọc thấy bên ngoài công thức. */
function visibleText(src: string): { text: string; html: string } {
  const html = renderToStaticMarkup(createElement(Fragment, null, processLatexText(src)));
  let out = "";
  let i = 0;
  for (;;) {
    const k = html.indexOf('<span class="katex', i);
    if (k < 0) { out += html.slice(i); break; }
    out += html.slice(i, k) + "§";
    const re = /<span\b|<\/span>/g;
    re.lastIndex = k;
    let depth = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) { depth += m[0] === "</span>" ? -1 : 1; if (depth === 0) break; }
    i = m ? m.index + 7 : html.length;
  }
  return { text: out.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), html };
}

/** Mã LaTeX thô lọt ra màn hình: lệnh \abc, ngoặc nhọn, dấu $ hoặc khối công thức hỏng. */
function leak(src: string): string {
  const { text, html } = visibleText(src);
  const raw: string[] = text.match(/\\[a-zA-Z]+\*?|[{}$]/g) ?? [];
  if (html.includes("exam-math-raw")) raw.push("MATH-RAW");
  return raw.join(" ");
}

const R = String.raw;

describe("lỗi thật trong các đề đang có (rà soát 16/11/2026)", () => {
  const cases: Record<string, string> = {
    "textbf lồng textit": R`\textbf{\textit{Sửa lại:}} Diện tích tam giác $ABC$ bằng $\sqrt{17}$.`,
    "textit chứa công thức có ngoặc": R`\textit{Bước 1: tính $\dfrac{a}{b}$.} Qua $M$`,
    "align* đứng trần": "Tìm tiệm cận:\n\\begin{align*}\na &= \\lim\\limits_{x \\to +\\infty} \\dfrac{y}{x}\\\\\n&= 2 \\ne 0.\n\\end{align*}\nDo đó",
    "hoac trong \\[ \\]": "Nghiệm:\n\\[\n\\hoac{&m = -1 \\text{ (thỏa mãn } m \\ge -4)\\\\&m = 17 \\text{ (thỏa mãn } m \\ge -4).}\n\\]\nDo đó",
    "hoac trong $$": R`$$\hoac{&x=1\\&x=2}$$`,
    "heva sau \\iff trong \\[": R`\[A \iff \heva{&x=1\\&y=2}\]`,
    "SuaLai": R`\SuaLai{Tốc độ của drone là $25$ mét/phút.}`,
    "RSb": R`\RSb{a) $\sin\left(x + \dfrac{\pi}{4}\right) = \dfrac{\sqrt{2}}{2}$.}{0,25}`,
    "RSb chứa hoac": R`\RSb{$\hoac{&x = k2\pi\\&x = \dfrac{\pi}{2} + k2\pi}$ $(k\in\mathbb{Z})$.}{0,25}`,
    "Bang và nh": "Cân nặng:\n\t\\Bang{5}{Cân nặng (kg) & \\nh{40}{45} & \\nh{45}{50} & \\nh{50}{55} & \\nh{55}{60} & \\nh{60}{65}\\\\\\hline\n\tSố học sinh & $5$ & $12$ & $15$ & $6$ & $2$}\n\t\\noindent Nhóm chứa mốt là",
    "nh ngoài bảng": R`ứng với nhóm \nh{50}{55}. Vậy`,
    "dots{}": R`Tần số tích luỹ: $3$; $11$; \dots{} nên nhóm`,
  };
  for (const [name, src] of Object.entries(cases)) {
    test(name, () => expect(leak(src)).toBe(""));
  }

  test("align* giữ nguyên nội dung và thành công thức hiển thị", () => {
    const { html } = visibleText("\\begin{align*}\na &= 1\\\\\n&= 2.\n\\end{align*}");
    expect(html).toContain("katex-display");
  });
  test("Sửa lại vẫn in đậm, nội dung còn nguyên", () => {
    const { html, text } = visibleText(R`\SuaLai{Tốc độ là $25$ mét/phút.}`);
    expect(html).toContain("<strong>");
    expect(text).toContain("Sửa lại:");
    expect(text).toContain("mét/phút.");
  });
  test("Bang thành bảng HTML, nh thành nửa khoảng", () => {
    const { html } = visibleText("\\Bang{2}{Cân nặng & \\nh{40}{45} & \\nh{45}{50}\\\\\\hline\nSố HS & $5$ & $12$}");
    expect(html).toContain("<table");
    expect((html.match(/<tr/g) ?? []).length).toBe(2);
    expect((html.match(/<td/g) ?? []).length).toBe(6);
    expect(html).toContain("[40;45)");
  });
  test("hoac trong \\[ \\] chỉ dựng một công thức", () => {
    const { text } = visibleText("\\[\n\\hoac{&m = -1\\\\&m = 17.}\n\\]");
    expect(text.trim()).toBe("§");
  });
});

describe("lưới an toàn: không lệnh nào hiện dạng mã thô", () => {
  const cases: Record<string, string> = {
    "lệnh toán nằm ngoài $": R`Suy ra \Rightarrow x = \dfrac{1}{2} và \overrightarrow{AB}`,
    "lệnh lạ có nội dung": R`\LenhLa{nội dung giữ lại} tiếp`,
    "lệnh lạ không tham số": R`trước \lenhkhongbiet sau`,
    "môi trường lạ": "\\begin{khunglạ}\nNội dung\n\\end{khunglạ}",
    "bf/it kiểu cũ": R`{\bf đậm} và {\it nghiêng} và {\bfseries đậm nữa}`,
    "underline, textcolor": R`\underline{gạch} \uline{a} \textcolor{red}{đỏ} \colorbox{yellow}{nền}`,
    "ref/label/footnote": R`xem hình \ref{fig:a}\label{b} và\footnote{chú thích}`,
    "mbox, vv, cung": R`$x=1 \mbox{ hoặc } x=2$, $\vv{AB}$, $\wideparen{AB}$, $\overarc{CD}$`,
    "lệnh lạ trong công thức": R`$\lenhla{x} + \ds\frac{1}{2}$`,
    "eqnarray": "\\begin{eqnarray*}a&=&1\\\\b&=&2\\end{eqnarray*}",
    "gather": "\\begin{gather*}a=1\\\\b=2\\end{gather*}",
    "equation": "\\begin{equation}a=1\\label{eq:1}\\end{equation}",
    "align* trong $ đơn": R`$\begin{align*}a&=1\\b&=2\end{align*}$`,
    "ngoặc trong công thức lệch": R`$\dfrac{1}{2$ và $x^{2}}$`,
    "left thiếu right": R`$\left( x + 1$`,
    "dấu $ lẻ": R`Giá $5 và $x = 1$`,
    "ngoặc nhọn nhóm": R`{Nhóm chữ} và {\small nhỏ}`,
    "ký tự thoát": R`50\% của A\&B a\_b \#1`,
    "xuống dòng có khoảng cách": R`Dòng 1.\\[2mm] Dòng 2`,
    "tabular có multicolumn": "\\begin{tabular}{|l|c|c|}\\hline\n\\multicolumn{2}{|c|}{Gộp} & $1$\\\\ \\hline\n\\textbf{A} & \\multirow{2}{*}{B} & C \\\\ \\hline\n\\end{tabular}",
    "ô bảng có hệ phương trình": "\\begin{tabular}{|c|c|}\\hline\n$\\heva{&x=1\\\\&y=2}$ & $\\begin{cases}a&b\\\\c&d\\end{cases}$\\\\ \\hline\n\\end{tabular}",
    "minipage, multicols": "\\begin{minipage}{0.5\\textwidth}\nTrái\n\\end{minipage}\n\\begin{multicols}{2}\nPhải\n\\end{multicols}",
    "buoc còn sót khi hiển thị": R`\buoc{0,25}{Tính đúng $\Delta = 9$.}`,
    "itemize lồng enumerate": "\\begin{itemize}\n\\item Một\n\\begin{enumerate}[a)]\n\\item con $x$\n\\end{enumerate}\n\\item Hai\n\\end{itemize}",
    "listEX": "\\begin{listEX}[2]\n\\item $a$;\n\\item $b$.\n\\end{listEX}",
    "cases đứng trần": "\\begin{cases}x=1\\\\y=2\\end{cases}",
    "hoac đứng trần lồng sâu": R`Suy ra \hoac{&x=\dfrac{\sqrt{\dfrac{1}{2}}}{3}\\&\heva{&x>0\\&x=2}} nên`,
    "includegraphics, vspace": R`\vspace{3mm}\includegraphics[width=3cm]{hinh.png}\hspace*{1cm}Chữ`,
    "chữ Việt trong công thức": R`$v = 25 mét/phút$ và $S = 3 (đơn vị diện tích)$`,
    "tikz chưa chuyển": "\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}",
  };
  for (const [name, src] of Object.entries(cases)) {
    test(name, () => expect(leak(src)).toBe(""));
  }

  test("lệnh lạ giữ lại nội dung", () => {
    expect(visibleText(R`\LenhLa{nội dung giữ lại} tiếp`).text).toContain("nội dung giữ lại");
  });
  test("ký tự thoát hiện đúng ký tự", () => {
    // Dấu { } và $ ở đây là nội dung thật nên kiểm bằng chuỗi cụ thể.
    const { text } = visibleText(R`50\% A\&B a\_b`);
    expect(text).toBe("50% A&B a_b");
    expect(visibleText(R`tập \{1; 2\} giá 5\$`).text).toBe("tập {1; 2} giá 5$");
  });
  test("lệnh toán ngoài $ được dựng thành công thức", () => {
    const { text } = visibleText(R`Suy ra \Rightarrow x`);
    expect(text).toContain("§");
  });
  test("multicolumn gộp ô", () => {
    const { html } = visibleText("\\begin{tabular}{|c|c|}\\multicolumn{2}{|c|}{Gộp}\\\\ a & b\\end{tabular}");
    expect(html).toContain('colSpan="2"');
  });
  test("buoc sót lại hiện kèm điểm", () => {
    expect(visibleText(R`\buoc{0,25}{Tính đúng.}`).text).toContain("0,25");
  });
});

describe("không làm hỏng nội dung đang hiện đúng", () => {
  test("chữ thường và công thức", () => {
    const { text } = visibleText(R`Cho hàm số $y = x^2$ có đồ thị $(C)$.`);
    expect(text).toBe("Cho hàm số § có đồ thị §.");
  });
  test("dấu so sánh trong chữ", () => {
    expect(visibleText("Nếu a < b và c > d thì").text).toBe("Nếu a < b và c > d thì");
  });
  test("\\\\ và xuống dòng thành <br/>", () => {
    const { html } = visibleText("Dòng 1.\\\\\nDòng 2");
    expect((html.match(/<br\/>/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });
  test("hoac trong $ đơn lên dòng riêng", () => {
    expect(visibleText(R`$\hoac{&x=1\\&x=2}$`).html).toContain("katex-display");
  });
  test("heva giữa công thức trong dòng vẫn ở trong dòng", () => {
    expect(visibleText(R`$A \iff \heva{&x=1\\&y=2}$`).html).not.toContain("katex-display");
  });
  test("ảnh công thức nhập từ Word", () => {
    const { html } = visibleText("Hình [[EXAM_INLINE_IMAGE:https://cdn.example/a.png]] đây");
    expect(html).toContain('src="https://cdn.example/a.png"');
  });
  test("ảnh có địa chỉ lạ bị chặn", () => {
    expect(visibleText("[[EXAM_INLINE_IMAGE:javascript:alert(1)]]").html).not.toContain("javascript:");
  });
  test("thẻ HTML trong nội dung không thành thẻ thật", () => {
    expect(visibleText("a <script>alert(1)</script> b").html).not.toContain("<script>");
  });
});

describe("lintLatexText", () => {
  test("nội dung đúng quy tắc không có cảnh báo", () => {
    const ok = [
      R`Cho $y = \dfrac{1}{x}$.\\ \textbf{Sửa lại:} $x = 1$.`,
      "\\[\\begin{aligned}a &= 1\\\\&= 2\\end{aligned}\\]",
      R`$\hoac{&x=1\\&x=2}$ và $v = 25\text{ (mét/phút)}$`,
      "\\begin{center}\n\\begin{tabular}{|l|c|}\\hline\n\\textbf{Nhóm} & $[40;45)$ \\\\ \\hline\n\\end{tabular}\n\\end{center}",
      R`\SuaLai{Đúng là $1$.} \nh{1}{2}`,
    ];
    for (const src of ok) expect(lintLatexText(src)).toEqual([]);
  });
  test("lệnh lạ, công thức hỏng và dấu $ lẻ đều được báo", () => {
    expect(lintLatexText(R`\LenhLa{x}`).some((issue) => issue.message.includes("\\LenhLa"))).toBe(true);
    expect(lintLatexText(R`$\dfrac{1}{2$`).length).toBeGreaterThan(0);
    expect(lintLatexText(R`Giá $5 nhé`).some((issue) => issue.level === "error")).toBe(true);
  });
  test("công thức không cứu được là lỗi nặng", () => {
    expect(lintLatexText(R`$a_1^2^3$`).some((issue) => issue.level === "error")).toBe(true);
  });
});

describe("tách đề", () => {
  test("RSb thành thang chấm buoc", () => {
    const [question] = parseLatexExam(R`\begin{ex}\diem{0,5} Giải phương trình.
\loigiai{\RSb{a) $x=1$.}{0,25}
\RSb{$\hoac{&x=1\\&x=2}$.}{0,25}}\end{ex}`, { essay: true });
    expect(question.type).toBe("essay");
    expect(question.rubric).toEqual([
      { points: 0.25, text: "a) $x=1$." },
      { points: 0.25, text: R`$\hoac{&x=1\\&x=2}$.` },
    ]);
  });
  test("lintExamSource chỉ ra đúng câu có vấn đề", () => {
    const source = R`\begin{ex} Câu tốt $x$ \choice{\True $1$}{$2$}{$3$}{$4$} \loigiai{Vì $x=1$.}\end{ex}
% ghi chú
\begin{ex} Câu lỗi \choice{\True $1$}{$2$}{$3$}{$4$} \loigiai{\LenhLa{x} và $\dfrac{1}{2}$}\end{ex}`;
    const report = lintExamSource(source);
    expect(report.map((item) => item.number)).toEqual([2]);
    expect(source.slice(report[0].start, report[0].end)).toContain("Câu lỗi");
    expect(report[0].issues.length).toBeGreaterThan(0);
  });
  test("ngoặc nhọn lệch làm mất lời giải được báo là lỗi", () => {
    const report = lintExamSource(R`\begin{ex} Câu $x$ \choice{\True $1$}{$2$}{$3$}{$4$} \loigiai{Vì $\dfrac{1}{2$ nên}\end{ex}`);
    expect(report).toHaveLength(1);
    expect(report[0].issues.some((issue) => issue.level === "error" && issue.where === "Cả câu")).toBe(true);
  });
});

describe("hệ viết bằng array có phân số", () => {
  test("thêm khoảng cách giữa các hàng có \\dfrac", async () => {
    const { spaceFractionRows } = await import("@/utils/textProcessor");
    const source = "\\left[ \\begin{array}{l} x = \\dfrac{\\pi}{6} + k2\\pi \\\\ x = \\dfrac{5\\pi}{6} + k2\\pi \\end{array} \\right.";
    expect(spaceFractionRows(source)).toContain("k2\\pi \\\\[0.75em] x =");
  });
  test("không đụng tới array không có phân số lớn hoặc đã có khoảng cách", async () => {
    const { spaceFractionRows } = await import("@/utils/textProcessor");
    const plain = "\\begin{array}{l} x = 1 \\\\ x = 2 \\end{array}";
    expect(spaceFractionRows(plain)).toBe(plain);
    const spaced = "\\begin{array}{l} x = \\dfrac{1}{2} \\\\[2mm] x = 2 \\end{array}";
    expect(spaceFractionRows(spaced)).toBe(spaced);
  });
});

describe("chữ dễ đọc trên màn hẹp", () => {
  test("gạch nối của LaTeX thành gạch ngang", () => {
    expect(visibleText("không có dấu trừ --- phương án A, trang 5--7, bài 2-3").text).toBe("không có dấu trừ — phương án A, trang 5–7, bài 2-3");
  });
  test("dấu câu và ngoặc dính liền công thức ngắn, không rơi xuống đầu dòng", () => {
    const { html, text } = visibleText(R`đường thẳng $a$, $b$ và số ($k \in \mathbb{Z}$).`);
    expect(text).toBe("đường thẳng §, § và số (§).");
    expect((html.match(/<span class="whitespace-nowrap"/g) ?? []).length).toBe(2);
    expect(html).toMatch(/<\/span>,<\/span>/);
    expect(html).toMatch(/whitespace-nowrap">\(<span/);
  });
  test("công thức dài vẫn được ngắt dòng", () => {
    expect(visibleText(R`Ta có $x_1 + x_2 + x_3 + x_4 + x_5 = 2\cdot(-1) + 3 - 1 = 7$.`).html).not.toContain('class="whitespace-nowrap"');
  });
});
