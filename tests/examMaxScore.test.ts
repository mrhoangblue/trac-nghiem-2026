import { expect, test } from "vitest";
import { examMaxScore } from "@/utils/examStructure";

const q = (type: string) => ({ type });
test("điểm tối đa của đề lấy từ các phần thật có", () => {
  expect(examMaxScore([q("essay"), q("essay")], { part1TotalScore: 3, part3TotalScore: 3, part4TotalScore: 4 })).toBe(4);
  expect(examMaxScore([...Array(12).fill(q("multiple_choice")), ...Array(4).fill(q("true_false")), ...Array(6).fill(q("short_answer"))], { part1TotalScore: 3, part3TotalScore: 3 })).toBe(10);
});
test("đề cũ thiếu cấu hình điểm thì coi là thang 10", () => {
  expect(examMaxScore([q("multiple_choice")], null)).toBe(10);
  expect(examMaxScore([], { part1TotalScore: 3 })).toBe(10);
});
