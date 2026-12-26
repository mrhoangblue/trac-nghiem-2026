import { describe, expect, it } from "vitest";
import { unfinishedQuestions } from "@/utils/examProgress";
import { questionStatus } from "@/utils/reviewStatus";
import type { ParsedQuestion } from "@/utils/latexParser";
const q = (id: number, type: string, correctAnswer?: unknown) => ({ id, type, correctAnswer }) as unknown as ParsedQuestion;
const list = [q(11, "multiple_choice", 1), q(12, "true_false", [true, false, true, true]), q(13, "short_answer", "3,5"), q(14, "essay")];

describe("câu chưa làm xong", () => {
  it("trả về số thứ tự câu, Đúng/Sai thiếu ý cũng tính, tự luận thì không", () => {
    expect(unfinishedQuestions(list, {}, {}, {})).toEqual([1, 2, 3]);
    expect(unfinishedQuestions(list, { 11: 0 }, { 12: [true, null, null, null] }, { 13: " " })).toEqual([2, 3]);
    expect(unfinishedQuestions(list, { 11: 0 }, { 12: [true, true, true, true] }, { 13: "2" })).toEqual([]);
  });
});

describe("trạng thái câu khi xem lại", () => {
  it("bỏ trống khác với làm sai", () => {
    expect(questionStatus(list[0], {}, {}, {})).toBe("blank");
    expect(questionStatus(list[0], { 11: 0 }, {}, {})).toBe("wrong");
    expect(questionStatus(list[0], { 11: 1 }, {}, {})).toBe("right");
    expect(questionStatus(list[1], {}, { 12: [null, null, null, null] }, {})).toBe("blank");
    expect(questionStatus(list[1], {}, { 12: [true, null, null, null] }, {})).toBe("wrong");
    expect(questionStatus(list[1], {}, { 12: [true, false, true, true] }, {})).toBe("right");
    expect(questionStatus(list[2], {}, {}, { 13: "" })).toBe("blank");
    expect(questionStatus(list[2], {}, {}, { 13: "3.5" })).toBe("right");
  });
  it("tự luận giữ cách tính cũ", () => {
    const essay = { scores: { 14: 0.5 }, maxPoints: new Map([[14, 1]]), graded: true };
    expect(questionStatus(list[3], {}, {}, {})).toBe("pending");
    expect(questionStatus(list[3], {}, {}, {}, essay)).toBe("partial");
    expect(questionStatus(list[3], {}, {}, {}, { ...essay, scores: { 14: 1 } })).toBe("right");
    expect(questionStatus(list[3], {}, {}, {}, { ...essay, graded: false })).toBe("pending");
  });
});
