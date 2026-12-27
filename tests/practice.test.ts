import { describe, expect, test } from "vitest";
import { checkPractice, nextPractice, practiceCandidates, practiceQueue } from "@/utils/practice";
import { partRates } from "@/utils/partRates";
import type { ParsedQuestion } from "@/utils/latexParser";

const now = Date.parse("2026-12-24T03:00:00Z");
const DAY = 86_400_000;
const q = (id: number, type: string, correctAnswer: ParsedQuestion["correctAnswer"], extra = {}) => ({ id, type, correctAnswer, questionText: `c${id}`, explanation: "", options: ["1", "2", "3", "4"], ...extra }) as ParsedQuestion;
const exam = [q(1, "multiple_choice", 0), q(2, "multiple_choice", 1), q(3, "true_false", [true, false, true, true]), q(4, "short_answer", "2,5"), q(5, "essay", ""), q(6, "short_answer", ""), q(7, "short_answer", "3", { requiresAnswerReview: true })];

describe("luyện lại câu sai", () => {
  test("lấy câu sai và câu bỏ trống, bỏ tự luận và câu chưa có đáp án", () => {
    const found = practiceCandidates("d", exam, JSON.stringify({ p1Ans: { 1: 0, 2: 3 }, p2Ans: { 3: [true, false, true, false] }, p3Ans: {} }));
    expect(found.map((item) => [item.question.id, item.blank])).toEqual([[2, false], [3, false], [4, true]]);
    expect(practiceCandidates("d", exam, "hỏng")).toEqual([]);
  });
  test("chấm cả ba dạng, dấu chấm và dấu phẩy như nhau", () => {
    expect(checkPractice(exam[0], 0)).toBe(true);
    expect(checkPractice(exam[2], [true, false, true, true])).toBe(true);
    expect(checkPractice(exam[2], [true, false, true])).toBe(false);
    expect(checkPractice(exam[3], "2.5")).toBe(true);
    expect(checkPractice(exam[3], null)).toBe(false);
  });
  test("đúng thì hai ngày sau hỏi lại, đúng lần nữa là xong; sai thì mai gặp lại", () => {
    const once = nextPractice(undefined, true, now);
    expect(once.stage).toBe(1);
    expect(once.dueAt).toBe(Date.parse("2026-12-25T17:00:00Z")); // 0 giờ ngày 26 ở Việt Nam
    expect(nextPractice(once, true, once.dueAt).stage).toBe(2);
    expect(nextPractice(once, false, once.dueAt)).toMatchObject({ stage: 0, dueAt: Date.parse("2026-12-26T17:00:00Z") });
  });
  test("câu tới hạn hỏi lại đứng đầu, rồi câu sai, câu bỏ trống; câu xong hoặc chưa tới hạn thì ẩn", () => {
    const items = ["trong", "sai", "hoilai", "xong", "chua"].map((key) => ({ key, blank: key === "trong" }));
    const states = { hoilai: { stage: 1 as const, dueAt: now - 1 }, xong: { stage: 2 as const, dueAt: 0 }, chua: { stage: 1 as const, dueAt: now + DAY } };
    expect(practiceQueue(items, states, now).map((item) => item.key)).toEqual(["hoilai", "sai", "trong"]);
  });
});

test("tỉ lệ đúng từng phần cộng qua nhiều bài, phần không có câu thì bỏ", () => {
  const a = { part1: { correct: 3, total: 4 }, part2: { details: [{ match: 4, maxMatch: 4 }, { match: 1, maxMatch: 4 }] }, part3: { correct: 0, total: 0 } };
  expect(partRates([a, { part1: { correct: 1, total: 4 } }, undefined])).toEqual([
    { key: "p1", right: 4, total: 8 }, { key: "p2", right: 5, total: 8 },
  ]);
});
