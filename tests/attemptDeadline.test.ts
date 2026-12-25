import { describe, expect, it } from "vitest";
import { ATTEMPT_GRACE_MS, attemptClock, attemptDeadline, essayWindowEnd, hasAnyAnswer, isLateAttempt } from "@/utils/attemptDeadline";

const MIN = 60_000;
const start = Date.parse("2026-12-30T19:00:00+07:00");

describe("hạn nộp của một lượt làm", () => {
  it("hết thời lượng, hoặc giờ đóng đề nếu tới trước", () => {
    expect(attemptDeadline({ durationMinutes: 90, closesAtMillis: null }, start)).toBe(start + 90 * MIN);
    expect(attemptDeadline({ durationMinutes: 90, closesAtMillis: start + 57 * MIN }, start)).toBe(start + 57 * MIN);
    expect(attemptDeadline({ durationMinutes: 90, closesAtMillis: start + 500 * MIN }, start)).toBe(start + 90 * MIN);
  });
  it("trễ trong khoảng bù mạng vẫn là đúng giờ", () => {
    const deadline = start + 90 * MIN;
    expect(isLateAttempt(deadline, deadline + ATTEMPT_GRACE_MS)).toBe(false);
    expect(isLateAttempt(deadline, deadline + ATTEMPT_GRACE_MS + 1)).toBe(true);
    expect(isLateAttempt(null, deadline * 2)).toBe(false);
  });
  it("đồng hồ theo giờ máy chủ, không âm", () => {
    expect(attemptClock({ durationMinutes: 90, closesAtMillis: null }, start, start + 10 * MIN)).toEqual({ elapsedSeconds: 600, remainingSeconds: 4800 });
    expect(attemptClock({ durationMinutes: 90, closesAtMillis: null }, start, start + 300 * MIN).remainingSeconds).toBe(0);
  });
});

describe("khung nộp ảnh tự luận", () => {
  it("nộp đúng giờ hoặc trễ ít thì có 5 phút, trễ quá 30 phút thì đóng", () => {
    const deadline = start + 90 * MIN;
    expect(essayWindowEnd(deadline, deadline)).toBe(deadline + 5 * MIN);
    expect(essayWindowEnd(deadline, deadline + 20 * MIN)).toBe(deadline + 25 * MIN);
    expect(essayWindowEnd(deadline, deadline + 31 * MIN)).toBe(deadline + 31 * MIN);
    expect(essayWindowEnd(null, deadline)).toBe(deadline + 5 * MIN);
  });
});

describe("bài có đáp án nào chưa", () => {
  it("bỏ qua ô rỗng và JSON hỏng", () => {
    expect(hasAnyAnswer("{}")).toBe(false);
    expect(hasAnyAnswer("hỏng")).toBe(false);
    expect(hasAnyAnswer(undefined)).toBe(false);
    expect(hasAnyAnswer(JSON.stringify({ p1Ans: {}, p2Ans: { 13: [null, null, null, null] }, p3Ans: { 15: " " } }))).toBe(false);
    expect(hasAnyAnswer(JSON.stringify({ p1Ans: { 1: 0 } }))).toBe(true);
    expect(hasAnyAnswer(JSON.stringify({ p2Ans: { 13: [null, false] } }))).toBe(true);
  });
});
