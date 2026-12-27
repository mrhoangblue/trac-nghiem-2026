import { describe, expect, it } from "vitest";
import { assignRolls, changeRoll, freeClassCode, isClassNumberCode, numberOf, sortedRolls, studentNumber, suggestClassCode } from "@/utils/studentNumber";

describe("mã lớp", () => {
  it.each([["12A1", "1201"], ["Toán 12A10 (2027)", "1210"], ["11 B2", "1102"], ["10-3", "1003"], ["Lớp 12 chuyên", "1201"], ["9A2", "9002"], ["Lớp 6", "6001"],
    ["Luyện thi 2027", "2001"], ["Ôn 2K9", "2001"], ["", "2001"]])("%s → %s", (name, code) => {
    expect(suggestClassCode(name)).toBe(code);
    expect(isClassNumberCode(code)).toBe(true);
  });
  it("lớp trùng tên số nhận mã trống kế tiếp, hết cả khối vẫn có mã", () => {
    expect(freeClassCode("12B1", new Set(["1201", "1202"]))).toBe("1203");
    expect(freeClassCode("12A99", new Set(["1299"]))).toBe("1201");
    const all = new Set(Array.from({ length: 99 }, (_, i) => `12${String(i + 1).padStart(2, "0")}`));
    expect(all.has(freeClassCode("12A1", all))).toBe(false);
  });
});

describe("số thứ tự", () => {
  const an = { uid: "u1", name: "Trần Văn An" }, binh = { uid: "u2", name: "Lê Bình" }, dung = { uid: "u3", name: "Đỗ Dũng" };
  it("xếp theo tên gọi, em vào sau nối tiếp, số cũ không đổi", () => {
    const first = sortedRolls([dung, binh, an]);
    expect(first).toEqual({ u1: 1, u2: 2, u3: 3 });
    expect(assignRolls(first, [an, binh, dung, { uid: "u4", name: "Anh" }])).toEqual({ ...first, u4: 4 });
  });
  it("em rời lớp vẫn giữ chỗ", () => {
    expect(assignRolls({ u1: 1, u2: 2 }, [an, dung])).toEqual({ u1: 1, u2: 2, u3: 3 });
  });
  it("đổi số: đang dùng thì hoán vị, của em đã rời lớp thì lấy lại", () => {
    const rolls = { u1: 1, u2: 2, u3: 3 };
    expect(changeRoll(rolls, "u1", 3, new Set(["u1", "u2", "u3"]))).toEqual({ u1: 3, u2: 2, u3: 1 });
    expect(changeRoll(rolls, "u1", 2, new Set(["u1", "u3"]))).toEqual({ u1: 2, u3: 3 });
    expect(changeRoll(rolls, "u1", 1, new Set(["u1"]))).toEqual(rolls);
  });
  it("số báo danh không trùng nhau kể cả khi lớp trên 99 em", () => {
    const all = ["1201", "1202", "1211", "9001"].flatMap((code) => Array.from({ length: 500 }, (_, i) => studentNumber(code, i + 1)));
    expect(new Set(all).size).toBe(all.length);
    expect(studentNumber("1201", 5)).toBe("120105");
  });
  it("dữ liệu hỏng thì coi như chưa có số", () => {
    expect(numberOf({ numberCode: "0101", studentRolls: { a: 1 } }, "a")).toBeNull();
    expect(numberOf({ numberCode: "1201", studentRolls: { a: "1" } }, "a")).toBeNull();
    expect(numberOf(undefined, "a")).toBeNull();
  });
});
