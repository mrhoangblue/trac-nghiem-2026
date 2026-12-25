import { describe, expect, it } from "vitest";
import { essayFinalizeQuestion, examProgress, missingWorkText, trueFalseState } from "@/utils/examProgress";

describe("đếm câu đã làm", () => {
  it("ảnh tự luận không làm tăng số câu đã trả lời", () => {
    const none = examProgress({ answered: 5, total: 21, essayCount: 3, essayPages: 0 });
    const some = examProgress({ answered: 5, total: 21, essayCount: 3, essayPages: 2 });
    expect([none.answered, none.total, none.missing]).toEqual([5, 18, 13]);
    expect([some.answered, some.total, some.missing]).toEqual([5, 18, 13]);
    expect(none.essayLabel).toBe("Tự luận: chưa có ảnh");
    expect(some.essayLabel).toBe("Tự luận: 2 trang");
  });
  it("đề không có tự luận giữ cách đếm cũ", () => {
    expect(examProgress({ answered: 9, total: 18, essayCount: 0, essayPages: 0 })).toMatchObject({ answered: 9, total: 18, missing: 9, percent: 50, essayLabel: null });
  });
  it("đề chỉ có tự luận không chia cho 0", () => {
    expect(examProgress({ answered: 0, total: 3, essayCount: 3, essayPages: 0 }).percent).toBe(0);
    expect(examProgress({ answered: 0, total: 3, essayCount: 3, essayPages: 1 }).percent).toBe(100);
  });
});

describe("câu nhắc trước khi nộp", () => {
  it("nêu cả câu còn trống và ảnh tự luận chưa nộp", () => {
    expect(missingWorkText(examProgress({ answered: 5, total: 21, essayCount: 3, essayPages: 0 }))).toBe("13 câu chưa làm xong và chưa có ảnh bài tự luận");
    expect(missingWorkText(examProgress({ answered: 5, total: 21, essayCount: 3, essayPages: 2 }))).toBe("13 câu chưa làm xong");
    expect(missingWorkText(examProgress({ answered: 18, total: 21, essayCount: 3, essayPages: 0 }))).toBe("chưa có ảnh bài tự luận");
    expect(missingWorkText(examProgress({ answered: 18, total: 21, essayCount: 3, essayPages: 2 }))).toBeNull();
  });
  it("hỏi lại số trang trước khi hoàn tất", () => {
    expect(essayFinalizeQuestion(0, 3)).toContain("chưa nộp trang nào");
    expect(essayFinalizeQuestion(2, 3)).toContain("2 trang cho 3 câu tự luận");
    expect(essayFinalizeQuestion(2, 1)).toContain("2 trang cho câu tự luận");
  });
});

describe("câu Đúng/Sai", () => {
  it("chỉ xong khi đủ 4 ý", () => {
    expect(trueFalseState(undefined)).toBe("empty");
    expect(trueFalseState([null, null, null, null])).toBe("empty");
    expect(trueFalseState([true, null, null, null])).toBe("partial");
    expect(trueFalseState([true, false, false, true])).toBe("done");
  });
});
