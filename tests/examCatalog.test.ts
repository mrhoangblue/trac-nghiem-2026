import { describe, expect, it } from "vitest";
import { canRetake, gradeFromClassName, matchesSearch, sortCatalog, otherGradeMatches } from "@/utils/examCatalog";

describe("tìm đề không cần gõ dấu", () => {
  it("bỏ dấu, chữ hoa và khoảng trắng thừa", () => {
    expect(matchesSearch("ĐỀ THI THỬ SỐ 03", "de thi thu")).toBe(true);
    expect(matchesSearch("ĐỀ THI THỬ SỐ 03", "  đề   thi ")).toBe(true);
    expect(matchesSearch("Đề thi thử Sở Thái Nguyên", "thai nguyen thu")).toBe(true);
    expect(matchesSearch("Đề thi thử", "lớp 11")).toBe(false);
    expect(matchesSearch("Đề thi thử", " ")).toBe(true);
  });
});

describe("khối của em lấy từ tên lớp", () => {
  it("đọc 10, 11, 12 ở đầu tên lớp", () => {
    expect(gradeFromClassName("12A1")).toBe("Lớp 12");
    expect(gradeFromClassName("Lớp 11 Toán")).toBe("Lớp 11");
    expect(gradeFromClassName("K10-2026")).toBe("Lớp 10");
    expect(gradeFromClassName("9A")).toBeNull();
    expect(gradeFromClassName("A112")).toBeNull();
    expect(gradeFromClassName(undefined)).toBeNull();
  });
});

describe("thứ tự kho đề", () => {
  const exam = (id: string, gradeLevel: string, status: "open" | "closed" | "upcoming" = "open", submissionId: string | null = null) => ({ id, gradeLevel, status, submissionId });
  const list = [exam("k11", "Lớp 11"), exam("dong", "Lớp 12", "closed"), exam("xong", "Lớp 12", "open", "s1"), exam("tn", "Thi Thử TN THPT"), exam("moi", "Lớp 12")];
  it("khối của em và đề chưa làm lên trước, đề đã đóng xuống cuối", () => {
    expect(sortCatalog(list, "Lớp 12").map((item) => item.id)).toEqual(["moi", "tn", "xong", "k11", "dong"]);
  });
  it("không biết khối thì chỉ đưa đề đóng xuống cuối", () => {
    expect(sortCatalog(list, null).map((item) => item.id)).toEqual(["k11", "tn", "moi", "xong", "dong"]);
  });
});

describe("làm lại đề", () => {
  it("còn lượt và đề đang mở mới được làm lại; 0 là không giới hạn", () => {
    expect(canRetake("open", 2, 1)).toBe(true);
    expect(canRetake("open", 2, 2)).toBe(false);
    expect(canRetake("open", 0, 9)).toBe(true);
    expect(canRetake("closed", 0, 1)).toBe(false);
  });
});

describe("tìm trong một khối", () => {
  it("gợi ý khối khác có đề trùng tên, bỏ khối đang xem", () => {
    const exams = [{ title: "Đề số 02", gradeLevel: "Lớp 11" }, { title: "Đề số 02 nâng cao", gradeLevel: "Lớp 11" }, { title: "Đề số 02", gradeLevel: "Lớp 12" }, { title: "Đề số 03", gradeLevel: "Lớp 10" }];
    expect(otherGradeMatches(exams, "Lớp 12", "so 02")).toEqual([{ grade: "Lớp 11", count: 2 }]);
  });
});
