import { describe, expect, it } from "vitest";
import { extractRubric, rubricProblems, rubricTotal } from "@/utils/essayRubric";

describe("extractRubric", () => {
  it("tách các \\buoc và giữ phần hướng dẫn chung", () => {
    const { rubric, explanation } = extractRubric("Hướng dẫn chung.\n\\buoc{0,25}{Tính $\\Delta = 9$.}\n\\buoc{0,5}{Hai nghiệm $\\{1,-2\\}$.}");
    expect(rubric).toEqual([
      { points: 0.25, text: "Tính $\\Delta = 9$." },
      { points: 0.5, text: "Hai nghiệm $\\{1,-2\\}$." },
    ]);
    expect(explanation).toBe("Hướng dẫn chung.");
    expect(rubricTotal(rubric)).toBe(0.75);
  });

  it("giữ nguyên lệnh viết sai để giáo viên thấy", () => {
    const text = "\\buoc{abc}{Nội dung}\n\\buoc{1}{";
    const result = extractRubric(text);
    expect(result.rubric).toEqual([]);
    expect(result.explanation).toBe(text);
  });

  it("xử lý ngoặc lồng nhau", () => {
    const { rubric } = extractRubric("\\buoc{1}{Có $\\frac{a}{b}$ và {nhóm}}");
    expect(rubric).toHaveLength(1);
    expect(rubric[0].text).toBe("Có $\\frac{a}{b}$ và {nhóm}");
  });

  it("không nhận \\buoc là tiền tố của lệnh khác", () => {
    expect(extractRubric("\\buocnhay{1}{x}").rubric).toEqual([]);
  });
});

describe("rubricProblems", () => {
  const questions = [{ id: 1, type: "essay", rubric: [{ points: 1, text: "a" }, { points: 0.5, text: "b" }] }];
  it("cảnh báo khi tổng \\buoc khác điểm của câu", () => {
    expect(rubricProblems(questions, new Map([[1, 2]]))).toHaveLength(1);
  });
  it("im lặng khi khớp", () => {
    expect(rubricProblems(questions, new Map([[1, 1.5]]))).toEqual([]);
  });
});
