import { describe, expect, it } from "vitest";
import { earlySubmitHeadline, finalWindowSeconds, isEarlySubmit, remainingExamSeconds } from "@/utils/earlySubmitWarning";

const minute = 60;
const start = Date.parse("2026-12-10T13:00:00.000Z");

describe("cảnh báo nộp bài sớm", () => {
  it("đề 90 phút: cảnh báo trước phút 80, từ phút 80 thì thôi", () => {
    expect(isEarlySubmit(true, 90, 10 * minute + 1)).toBe(true);
    expect(isEarlySubmit(true, 90, 10 * minute)).toBe(false);
    expect(isEarlySubmit(true, 90, 0)).toBe(false);
  });
  it("đề ngắn dùng 20% thời lượng", () => {
    expect(finalWindowSeconds(50)).toBe(600);
    expect(finalWindowSeconds(45)).toBe(540);
    expect(finalWindowSeconds(15)).toBe(180);
  });
  it("đề không bật thì không bao giờ cảnh báo", () => {
    expect(isEarlySubmit(false, 90, 5000)).toBe(false);
    expect(isEarlySubmit(undefined, 90, 5000)).toBe(false);
  });
  it("thời gian còn lại theo thời lượng", () => {
    expect(remainingExamSeconds({ duration: 90, endTime: null }, start, start + 30 * 60_000)).toBe(3600);
    expect(remainingExamSeconds({ duration: 90, endTime: null }, start, start + 200 * 60_000)).toBe(0);
  });
  it("vào trễ: tính theo giờ đóng đề nếu đến trước", () => {
    expect(remainingExamSeconds({ duration: 90, endTime: "2026-12-10T13:20:00.000Z" }, start, start + 12 * 60_000)).toBe(480);
  });
  it("chưa có mốc bắt đầu thì tính cả thời lượng", () => {
    expect(remainingExamSeconds({ duration: 90, endTime: null }, null, start)).toBe(5400);
  });
  it("câu cảnh báo có và không có tên giáo viên", () => {
    expect(earlySubmitHeadline(" Nguyễn Văn Hoàng ")).toBe("Thầy/Cô Nguyễn Văn Hoàng cảnh báo: em không nên nộp bài sớm!");
    expect(earlySubmitHeadline("")).toBe("Thầy/Cô cảnh báo: em không nên nộp bài sớm!");
  });
});
