import { describe, expect, it } from "vitest";
import { normalizeHonorific } from "@/utils/teacherHonorific";
import { earlySubmitHeadline, finalWindowSeconds, isEarlySubmit } from "@/utils/earlySubmitWarning";

const minute = 60;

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
  it("câu cảnh báo có và không có tên giáo viên", () => {
    expect(earlySubmitHeadline(" Nguyễn Văn Hoàng ", "Thầy")).toBe("Thầy Nguyễn Văn Hoàng cảnh báo: em không nên nộp bài sớm!");
    expect(earlySubmitHeadline("Trần Thị B", "Cô")).toBe("Cô Trần Thị B cảnh báo: em không nên nộp bài sớm!");
    expect(earlySubmitHeadline("", "Cô")).toBe("Cô cảnh báo: em không nên nộp bài sớm!");
  });
  it("chưa chọn danh xưng hoặc giá trị lạ thì gọi Thầy/Cô", () => {
    expect(earlySubmitHeadline("Trần B")).toBe("Thầy/Cô Trần B cảnh báo: em không nên nộp bài sớm!");
    expect(earlySubmitHeadline("Trần B", "")).toBe("Thầy/Cô Trần B cảnh báo: em không nên nộp bài sớm!");
    expect(normalizeHonorific("Mr")).toBeNull();
    expect(normalizeHonorific("Cô")).toBe("Cô");
  });
});
