import { describe, expect, test } from "vitest";
import { decideAssignmentAutoPublish, decideEssayAutoPublish, HOLD_REASON_TEXT } from "@/utils/autoGradeDecision";
import type { AiAssignmentResult, AiGradingResult, AiQuestionResult } from "@/utils/aiGradingTypes";

const q = (extra: Partial<AiQuestionResult> = {}): AiQuestionResult => ({ questionId: 1, score: 1, max: 2, confidence: "high", unreadable: false, comment: "Tốt.", steps: [], ...extra });
const result = (questions: AiQuestionResult[]): AiGradingResult => ({ questions, generalComment: "", model: "m", gradedAtMillis: 1, usage: null });
const exam = [{ id: 1, max: 2, hasGuide: true }];

describe("AI tự công bố điểm tự luận", () => {
  test("đọc rõ, đủ câu thì công bố đúng điểm và nhận xét", () => {
    expect(decideEssayAutoPublish(result([q()]), exam)).toEqual({ publish: true, scores: { "1": 1 }, comments: { "1": "Tốt." } });
    expect(decideEssayAutoPublish(result([q({ confidence: "medium" })]), exam).publish).toBe(true);
  });
  test.each([
    ["không đọc được", [q({ unreadable: true })], exam, "unreadable"],
    ["AI không chắc", [q({ confidence: "low" })], exam, "low_confidence"],
    ["thiếu câu", [], exam, "missing_question"],
    ["điểm vượt tối đa", [q({ score: 3 })], exam, "invalid_score"],
    ["điểm không phải số", [q({ score: Number.NaN })], exam, "invalid_score"],
    ["câu không có đáp số hay thang chấm", [q()], [{ id: 1, max: 2, hasGuide: false }], "no_guide"],
  ])("giữ lại cho giáo viên khi %s", (_name, questions, info, reason) => {
    expect(decideEssayAutoPublish(result(questions as AiQuestionResult[]), info as typeof exam)).toEqual({ publish: false, reasons: [reason] });
    expect(HOLD_REASON_TEXT[reason as keyof typeof HOLD_REASON_TEXT]).toBeTruthy();
  });
  test("đề không có câu tự luận thì không công bố", () => {
    expect(decideEssayAutoPublish(result([]), []).publish).toBe(false);
  });
});

describe("AI tự công bố điểm bài tập lớp", () => {
  const a = (extra: Partial<AiAssignmentResult> = {}): AiAssignmentResult => ({ score: 8, maxScore: 10, confidence: "high", unreadable: false, comment: "", items: [], model: "m", gradedAtMillis: 1, usage: null, ...extra });
  test("công bố khi rõ, giữ lại khi mờ, không chắc hoặc điểm sai khoảng", () => {
    expect(decideAssignmentAutoPublish(a(), 10)).toEqual({ publish: true, score: 8 });
    expect(decideAssignmentAutoPublish(a({ unreadable: true }), 10)).toEqual({ publish: false, reasons: ["unreadable"] });
    expect(decideAssignmentAutoPublish(a({ confidence: "low" }), 10)).toEqual({ publish: false, reasons: ["low_confidence"] });
    expect(decideAssignmentAutoPublish(a({ score: 11 }), 10)).toEqual({ publish: false, reasons: ["invalid_score"] });
  });
});
