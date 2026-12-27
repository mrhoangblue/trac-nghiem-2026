import { describe, expect, it } from "vitest";
import { filledCount, fillState, readSheetId, sheetProblems, toggleDigit } from "@/utils/paperSheet";
import { buildExamVersion, paperVersioning, seatVersionCode, versionCodes } from "@/utils/examVersions";

const q = (id: number, questionText = `Câu hỏi ${id}`) => ({ id, type: "multiple_choice", questionText, options: ["a", "b", "c", "d"], correctAnswer: 0 }) as never;

describe("số báo danh và mã đề tự tô", () => {
  it("nhận số tô lệch cột và số 0 ở đầu, không nhận khi hở ô", () => {
    expect(fillState("", "120105")).toBe("empty");
    expect(fillState("1201", "120105")).toBe("partial");
    expect(fillState("120105", "120105")).toBe("ok");
    expect(fillState("  120105", "120105")).toBe("ok");
    expect(fillState("120150", "120105")).toBe("wrong");
    expect(fillState("12 0105", "120105")).toBe("wrong");
    expect(fillState("0101", "101")).toBe("ok");
    expect(fillState("101", "101")).toBe("ok");
    expect(fillState("0", "101")).toBe("partial");
  });
  it("lúc làm bài chỉ cho biết đã tô đủ, không lộ đúng sai", () => {
    expect(filledCount("120150", "120105")).toBe(filledCount("120105", "120105"));
    expect(filledCount("1201", "120105")).toBe("partial");
    expect(filledCount("", "0101")).toBe("empty");
  });
  it("mỗi cột giữ một số, chạm lại thì tẩy", () => {
    expect(toggleDigit("", 2, "5", 8)).toBe("  5");
    expect(toggleDigit("12", 1, "7", 8)).toBe("17");
    expect(toggleDigit("17", 1, "7", 8)).toBe("1");
  });
  it("bỏ dữ liệu lạ", () => {
    expect(readSheetId({ sbd: "12a", ma: 5 })).toEqual({ sbd: "", ma: "" });
    expect(readSheetId(null)).toEqual({ sbd: "", ma: "" });
  });
  it("chỉ báo lỗi cho bài thi giấy; em ngoài lớp không cần số báo danh", () => {
    const bai = { paperStyle: "self", sheetRequired: true, examCode: "102", studentNumber: "120105", sheet: { sbd: "120105", ma: "0101" } };
    expect(sheetProblems(bai)).toEqual(["tô sai mã đề (0101)"]);
    expect(sheetProblems({ ...bai, studentNumber: undefined, sheet: undefined })).toEqual(["chưa tô mã đề"]);
    expect(sheetProblems({ ...bai, leftPaper: true })).toEqual([]);
    expect(sheetProblems({ examCode: "102" })).toEqual([]);
  });
});

describe("thi giấy tự trộn đề", () => {
  const cau = Array.from({ length: 12 }, (_, i) => q(i + 1));
  it("trộn cả khi giáo viên không bật nhiều mã, giữ cài đặt khi có", () => {
    const v = paperVersioning(null, cau);
    expect(versionCodes(v)).toEqual(["101", "102", "103", "104"]);
    expect(buildExamVersion(cau, v, "102", "de").questions.map((x) => x.id)).not.toEqual(cau.map((x: { id: number }) => x.id));
    expect(paperVersioning({ enabled: true, count: 6, firstCode: 201 }, cau)).toMatchObject({ count: 6, firstCode: 201 });
  });
  it("đề có câu nhắc tới câu khác thì giữ thứ tự câu", () => {
    expect(paperVersioning(null, [...cau, q(13, "Dùng kết quả câu 3, tính...")]).shuffleQuestions).toBe(false);
    expect(paperVersioning(null, cau).shuffleQuestions).toBe(true);
  });
  it("hai em ngồi cạnh khác mã, làm lại đổi mã", () => {
    const codes = ["101", "102", "103", "104"];
    expect(seatVersionCode(codes, 5, 0)).not.toBe(seatVersionCode(codes, 6, 0));
    expect(seatVersionCode(codes, 5, 0)).not.toBe(seatVersionCode(codes, 5, 1));
    expect(seatVersionCode([], 5, 0)).toBeNull();
  });
});
