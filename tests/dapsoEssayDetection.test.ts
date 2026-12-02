import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { importDocx, importTex, questionsToLatex } from "@/lib/examFileImport";
import { parseLatexExam } from "@/utils/latexParser";
import { smartParseLatex } from "@/utils/smartParseLatex";

const tex = String.raw`
\documentclass{article}
\begin{document}
\begin{ex} Câu trắc nghiệm.
\choice{\True $1$}{$2$}{$3$}{$4$}
\end{ex}
\begin{ex} Câu trả lời ngắn.
\shortans{$5$}
\end{ex}
\begin{ex} Giải phương trình $x^2-4=0$.
\dapso{$x=\pm 2$}
\loigiai{Ta có $x^2=4$.}
\end{ex}
\begin{ex} Câu chưa có lệnh đáp án nào.
\end{ex}
\end{document}
`;

describe("nhận diện câu tự luận bằng \\dapso khi upload file", () => {
  it("file .tex: khối có \\dapso là câu tự luận, giữ đáp số để giáo viên đối chiếu", async () => {
    const result = await importTex(strToU8(tex), "de.tex");
    expect(result.questions.map((question) => question.type)).toEqual([
      "multiple_choice", "short_answer", "essay", "essay",
    ]);
    expect(result.questions[2].correctAnswer).toBe("$x=\\pm 2$");
    expect(result.questions[2].explanation).toContain("x^2=4");
  });

  it("file .tex: chỉ cảnh báo câu thật sự thiếu lệnh đáp án, không tính câu \\dapso", async () => {
    const result = await importTex(strToU8(tex), "de.tex");
    expect(result.warnings.join("\n")).toMatch(/1 câu chưa có/);
  });

  it("Smart Input vẫn xếp khối \\dapso vào Phần IV", () => {
    const parts = smartParseLatex(tex, { essay: true });
    expect(parts.counts).toMatchObject({ p1: 1, p3: 1, p4: 2 });
    expect(parts.part4).toContain("\\dapso");
  });

  it("đổi câu tự luận sang LaTeX giữ \\dapso và \\diem, không biến thành \\shortans", () => {
    const latex = questionsToLatex([{
      id: 1, type: "essay", questionText: "Chứng minh $a+b\\ge 2\\sqrt{ab}$.", correctAnswer: "đpcm", explanation: "Dùng AM-GM.", points: 1.5,
    }]);
    expect(latex).toContain("\\dapso{đpcm}");
    expect(latex).not.toContain("\\shortans");
    const parts = smartParseLatex(latex, { essay: true });
    expect(parts.counts.p4).toBe(1);
    const [question] = parseLatexExam(parts.part4, { essay: true });
    expect(question).toMatchObject({ type: "essay", correctAnswer: "đpcm", points: 1.5 });
  });

  it("file Word: câu có \\dapso{...} là câu tự luận", async () => {
    const paragraph = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
    const documentXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
${paragraph("Câu 1. Tính giới hạn của dãy số.")}
${paragraph("\\dapso{3}")}
${paragraph("Câu 2. Chọn đáp án đúng.")}
${paragraph("A. 1")}${paragraph("B. 2")}${paragraph("C. 3")}${paragraph("D. 4")}
${paragraph("Đáp án: B")}
</w:body></w:document>`;
    const docx = zipSync({ "word/document.xml": strToU8(documentXml) });
    const result = await importDocx(docx, "de.docx");
    expect(result.questions.map((question) => question.type)).toEqual(["essay", "multiple_choice"]);
    expect(result.questions[0].correctAnswer).toBe("3");
    expect(result.questions[0].questionText).not.toContain("\\dapso");
    expect(smartParseLatex(result.latex, { essay: true }).counts).toMatchObject({ p1: 1, p4: 1 });
  });
});
