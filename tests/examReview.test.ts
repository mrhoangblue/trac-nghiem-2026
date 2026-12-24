import { describe, expect, test } from "vitest";
import { REVIEW_TYPE_META, essayReviewIssues, reviewQuestionIssues, reviewTypeMeta } from "@/utils/examReview";
import { EXAM_STRUCTURES } from "@/utils/examStructure";
import type { ParsedQuestion } from "@/utils/latexParser";

const q = (extra: Partial<ParsedQuestion>): ParsedQuestion => ({ id: 1, type: "essay", questionText: "Giải phương trình.", correctAnswer: "", explanation: "", ...extra }) as ParsedQuestion;

describe("trang kiểm duyệt đề", () => {
  test("mọi loại câu mà đề cho phép đều có nhãn riêng", () => {
    expect(Object.keys(REVIEW_TYPE_META)).toHaveLength(EXAM_STRUCTURES.find((item) => item.value === "p1234")!.parts.length);
  });
  test("câu tự luận là Phần IV, không bị báo loại chưa xác định", () => {
    expect(reviewTypeMeta("essay").short).toBe("Phần IV");
    expect(reviewQuestionIssues(q({}))).toEqual([]);
  });
  test("loại lạ không bị ghi nhầm thành Phần I", () => {
    expect(reviewTypeMeta("la").short).not.toBe("Phần I");
    expect(reviewQuestionIssues(q({ type: "la" as ParsedQuestion["type"] }))).toContain("Loại câu hỏi chưa xác định");
  });
  test("vẫn bắt lỗi thiếu đáp án của ba phần đầu", () => {
    expect(reviewQuestionIssues(q({ type: "multiple_choice", options: ["1", "2"], correctAnswer: -1 }))).toContain("Thiếu đáp án đúng");
    expect(reviewQuestionIssues(q({ type: "true_false", options: ["1", "2"], correctAnswer: [true] }))).toContain("Đáp án đúng/sai chưa đủ");
    expect(reviewQuestionIssues(q({ type: "short_answer", correctAnswer: "" }))).toContain("Thiếu đáp án trả lời ngắn");
  });
  test("báo thang chấm lệch điểm và câu tự luận không có điểm", () => {
    const issues = essayReviewIssues([q({ id: 7, points: 1, rubric: [{ points: 0.5, text: "Ý 1" }] })], 1);
    expect(issues.get(7)?.[0]).toMatch(/Thang chấm/);
    expect(essayReviewIssues([q({ id: 8 })], 0).get(8)).toContain("Chưa có điểm");
    expect(essayReviewIssues([q({ id: 9, points: 1 })], 1).size).toBe(0);
  });
});
