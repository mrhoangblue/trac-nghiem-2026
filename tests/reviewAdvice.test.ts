import { describe, expect, it } from "vitest";
import { reviewAdvice } from "@/utils/reviewStatus";
const s = (label: string, ratio: number | null) => ({ label, ratio });
describe("lời nhắn sau khi nộp bài", () => {
  it("nêu phần làm tốt nhất và một phần nên ôn trước", () => {
    expect(reviewAdvice([s("Phần I", 0.8), s("Phần II", 0.5), s("Phần III", 0.1)], 0, 22)).toEqual({ good: "Phần I", next: { kind: "section", label: "Phần III" } });
  });
  it("bỏ trống từ một phần ba số câu thì nhắc làm hết trước đã", () => {
    expect(reviewAdvice([s("Phần I", 0.6), s("Phần II", 0)], 8, 22)).toEqual({ good: "Phần I", next: { kind: "blank", count: 8 } });
  });
  it("không khen phần chưa được điểm, không bắt ôn phần đã đúng hết", () => {
    expect(reviewAdvice([s("Phần I", 0)], 0, 10)).toEqual({ good: null, next: { kind: "section", label: "Phần I" } });
    expect(reviewAdvice([s("Phần I", 1), s("Phần II", 1)], 0, 10)).toEqual({ good: "Phần I", next: null });
  });
  it("phần làm được dưới một nửa thì chưa khen", () => {
    expect(reviewAdvice([s("Phần I", 0), s("Phần II", 0.12)], 16, 18).good).toBeNull();
  });
  it("chỉ có một phần thì không vừa khen vừa bảo ôn cùng phần đó; phần chờ chấm bỏ qua", () => {
    expect(reviewAdvice([s("Phần I", 0.6), s("Phần IV", null)], 0, 10)).toEqual({ good: null, next: { kind: "section", label: "Phần I" } });
  });
});
