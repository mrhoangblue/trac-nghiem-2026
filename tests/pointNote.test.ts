import { describe, expect, it } from "vitest";
import { pointNote } from "@/utils/examProgress";
const many = (type: string, count: number) => Array.from({ length: count }, () => ({ type }));
describe("ghi chú điểm mỗi câu", () => {
  const exam = [...many("multiple_choice", 12), ...many("true_false", 4), ...many("short_answer", 6)];
  it("chia theo tổng điểm thật của phần", () => {
    expect(pointNote("multiple_choice", exam, { part1TotalScore: 3, part3TotalScore: 3 })).toBe("Mỗi câu 0,25 điểm");
    expect(pointNote("short_answer", exam, { part1TotalScore: 3, part3TotalScore: 3 })).toBe("Mỗi câu 0,5 điểm");
    expect(pointNote("multiple_choice", many("multiple_choice", 20), { part1TotalScore: 10, part3TotalScore: 0 })).toBe("Mỗi câu 0,5 điểm");
  });
  it("chia lẻ thì làm tròn hai chữ số và ghi khoảng", () => {
    expect(pointNote("short_answer", many("short_answer", 6), { part1TotalScore: 0, part3TotalScore: 2 })).toBe("Mỗi câu khoảng 0,33 điểm");
  });
  it("Đúng/Sai nói rõ điểm tăng theo số ý; tự luận và phần không có điểm thì không ghi", () => {
    expect(pointNote("true_false", exam, { part1TotalScore: 3, part3TotalScore: 3 })).toBe("Đúng cả 4 ý được 1 điểm");
    expect(pointNote("essay", many("essay", 3), { part1TotalScore: 3, part3TotalScore: 3 })).toBeNull();
    expect(pointNote("short_answer", exam, { part1TotalScore: 3, part3TotalScore: 0 })).toBeNull();
  });
});
