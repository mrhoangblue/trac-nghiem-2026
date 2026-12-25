import { describe, expect, it } from "vitest";
import {
  defaultEssayTotal, examPartSummary, essayPointProblems, essayQuestionPoints, explicitEssayTotal, hasEssayPart, isEssayOnly, normalizeStructure, structureForCounts, withEssayPoints,
} from "@/utils/examStructure";

const essay = (id: number, points?: number) => ({ id, type: "essay", ...(points ? { points } : {}) });

describe("cấu trúc đề", () => {
  it("đề cũ không có structure là 3 phần", () => {
    expect(normalizeStructure(undefined)).toBe("p123");
    expect(normalizeStructure("rác")).toBe("p123");
  });
  it("nhận biết phần tự luận", () => {
    expect(hasEssayPart("p1234")).toBe(true);
    expect(hasEssayPart("p123")).toBe(false);
    expect(isEssayOnly("p4")).toBe(true);
    expect(isEssayOnly("p1234")).toBe(false);
  });
  it("chọn cấu trúc theo số câu", () => {
    const counts = { p1: 0, p2: 0, p3: 0, p4: 3 };
    expect(structureForCounts("p123", counts)).toBe("p4");
    expect(structureForCounts("p123", { ...counts, p1: 12 })).toBe("p1234");
    expect(structureForCounts("p123", { ...counts, p4: 0 })).toBe("p123");
  });
  it("tổng điểm tự luận mặc định", () => {
    expect(defaultEssayTotal("p4")).toBe(10);
    expect(defaultEssayTotal("p1234")).toBe(3);
  });
});

describe("điểm từng câu tự luận", () => {
  it("chia đều khi không có \\diem", () => {
    expect([...essayQuestionPoints([essay(1), essay(2), essay(3)], 3).values()]).toEqual([1, 1, 1]);
  });
  it("câu có \\diem giữ điểm, phần còn lại chia đều", () => {
    const map = essayQuestionPoints([essay(1, 2), essay(2), essay(3)], 5);
    expect(map.get(1)).toBe(2);
    expect(map.get(2)).toBe(1.5);
    expect(map.get(3)).toBe(1.5);
  });
  it("làm tròn 2 chữ số", () => {
    expect(essayQuestionPoints([essay(1), essay(2), essay(3)], 10).get(1)).toBe(3.33);
  });
  it("tổng tường minh chỉ có khi MỌI câu có điểm", () => {
    expect(explicitEssayTotal([essay(1, 1), essay(2, 2)])).toBe(3);
    expect(explicitEssayTotal([essay(1, 1), essay(2)])).toBeNull();
  });
  it("cảnh báo khi vượt hoặc lệch tổng", () => {
    expect(essayPointProblems([essay(1, 2), essay(2, 2)], 3)).toHaveLength(1);
    expect(essayPointProblems([essay(1, 1), essay(2, 1)], 3)).toHaveLength(1);
    expect(essayPointProblems([essay(1, 1.5), essay(2, 1.5)], 3)).toEqual([]);
  });
  it("withEssayPoints chỉ đổi đúng câu và bỏ điểm khi null", () => {
    const next = withEssayPoints([essay(1, 1), essay(2)], 2, 1.234);
    expect(next[0]).toEqual(essay(1, 1));
    expect(next[1]).toEqual({ id: 2, type: "essay", points: 1.23 });
    expect(withEssayPoints(next, 2, null)[1]).toEqual({ id: 2, type: "essay" });
  });
});

describe("các phần hiện ở màn bìa đề", () => {
  const make = (type: string, count: number) => Array.from({ length: count }, () => ({ type }));
  it("đề 4 phần có đủ Tự luận và tổng khớp số câu", () => {
    const questions = [...make("multiple_choice", 12), ...make("true_false", 2), ...make("short_answer", 4), ...make("essay", 3)];
    const parts = examPartSummary(questions);
    expect(parts.map((part) => [part.label, part.count])).toEqual([["Trắc nghiệm", 12], ["Đúng/Sai", 2], ["Trả lời ngắn", 4], ["Tự luận", 3]]);
    expect(parts.reduce((sum, part) => sum + part.count, 0)).toBe(questions.length);
  });
  it("bỏ phần không có câu", () => {
    expect(examPartSummary(make("essay", 3)).map((part) => part.key)).toEqual(["p4"]);
    expect(examPartSummary([...make("multiple_choice", 12), ...make("true_false", 4)]).map((part) => part.key)).toEqual(["p1", "p2"]);
  });
});
