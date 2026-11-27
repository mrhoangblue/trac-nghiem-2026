import { describe, expect, it } from "vitest";
import { stripQuestionAnswers, studentExamView } from "@/lib/examAnswerKey";
import { parseLatexExam, type ParsedQuestion } from "@/utils/latexParser";

describe("đáp án không lộ cho học sinh", () => {
  it("gỡ đáp án, lời giải và thang chấm khỏi câu hỏi", () => {
    const question = {
      id: 1, type: "essay", content: "Giải phương trình", correctAnswer: "x=1", explanation: "Lời giải",
      rubric: [{ points: 1, text: "bí mật" }],
    } as unknown as ParsedQuestion;
    const visible = stripQuestionAnswers(question) as unknown as Record<string, unknown>;
    expect(visible.content).toBe("Giải phương trình");
    expect(visible.correctAnswer).toBeNull();
    expect(visible.explanation).toBe("");
    expect(JSON.stringify(visible)).not.toContain("bí mật");
  });

  it("đề gửi học sinh không có mã nguồn LaTeX", () => {
    const view = studentExamView("e1", { title: "Đề", rawLatex: { part1: "\\ex ..." }, rawLatexSource: { key: "k" }, authorEmail: "a@b.c", questions: [] });
    const text = JSON.stringify(view);
    expect(text).not.toContain("rawLatex");
    expect(text).not.toContain("a@b.c");
  });
});

describe("parser đề LaTeX", () => {
  it("tách câu tự luận kèm thang chấm trong \\loigiai", () => {
    const questions = parseLatexExam("\\begin{ex}\nGiải $x^2=1$.\n\\loigiai{\\buoc{0,5}{Có $x=1$.}\\buoc{0,5}{Có $x=-1$.}}\n\\end{ex}", { essay: true });
    expect(questions).toHaveLength(1);
    expect(questions[0].type).toBe("essay");
    expect(questions[0].rubric?.map((step) => step.points)).toEqual([0.5, 0.5]);
  });
});
