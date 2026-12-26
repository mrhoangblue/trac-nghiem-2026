import { describe, expect, it } from "vitest";
import { groupClassExams } from "@/utils/studentExams";

const exam = (id: string, status: "open" | "upcoming" | "closed", extra = {}) => ({ id, status, startTime: null, endTime: null, createdAt: null, submitted: false, ...extra });
const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

describe("chia nhóm bài thi của học sinh", () => {
  it("bài cần làm: hạn gần nhất lên đầu, không hạn xếp cuối", () => {
    const groups = groupClassExams([exam("khong-han", "open"), exam("xa", "open", { endTime: "2026-12-30T00:00:00Z" }), exam("gan", "open", { endTime: "2026-12-27T00:00:00Z" })]);
    expect(ids(groups.todo)).toEqual(["gan", "xa", "khong-han"]);
  });
  it("bài sắp mở: mở sớm nhất lên đầu", () => {
    const groups = groupClassExams([exam("sau", "upcoming", { startTime: "2026-12-30T00:00:00Z" }), exam("truoc", "upcoming", { startTime: "2026-12-28T00:00:00Z" })]);
    expect(ids(groups.upcoming)).toEqual(["truoc", "sau"]);
  });
  it("bài đã làm ở nhóm Đã làm dù đề còn mở hay đã đóng, đề mới giao lên đầu", () => {
    const groups = groupClassExams([exam("cu", "closed", { submitted: true, createdAt: "2026-12-01T00:00:00Z" }), exam("moi", "open", { submitted: true, createdAt: "2026-12-20T00:00:00Z" })]);
    expect(ids(groups.done)).toEqual(["moi", "cu"]);
    expect([...groups.todo, ...groups.missed]).toEqual([]);
  });
  it("bài đã đóng mà chưa làm nằm riêng, vừa đóng lên đầu", () => {
    const groups = groupClassExams([exam("lau", "closed", { endTime: "2026-12-01T00:00:00Z" }), exam("vua", "closed", { endTime: "2026-12-25T00:00:00Z" })]);
    expect(ids(groups.missed)).toEqual(["vua", "lau"]);
  });
});
