import { describe, expect, it } from "vitest";
import { classWork, groupAssignments, quickDue, searchStudents, ungraded } from "@/utils/teacherClass";
import type { ClassAssignmentView } from "@/utils/classroomTypes";

const NOW = new Date(2026, 11, 26, 15, 0).getTime();
const HOUR = 3_600_000;
const bt = (id: string, extra: Partial<ClassAssignmentView> = {}): ClassAssignmentView => ({
  id, title: id, description: "", dueAt: null, acceptingSubmissions: true, status: "open", createdAt: null,
  submittedCount: 0, gradedCount: 0, totalStudents: 10, ...extra,
});

describe("ungraded", () => {
  it("đếm bài đã nộp mà chưa có điểm, không bao giờ âm", () => {
    expect(ungraded(bt("a", { submittedCount: 5, gradedCount: 2 }))).toBe(3);
    expect(ungraded(bt("a", { submittedCount: 1, gradedCount: 2 }))).toBe(0);
  });
});

describe("groupAssignments", () => {
  it("bài còn phải chấm đứng riêng dù đã khóa; đang nhận xếp gần hạn trước", () => {
    const groups = groupAssignments([
      bt("khoa", { status: "closed" }),
      bt("cham", { status: "closed", submittedCount: 2 }),
      bt("khonghan"),
      bt("xa", { dueAt: new Date(NOW + 90 * HOUR).toISOString() }),
      bt("gan", { dueAt: new Date(NOW + 5 * HOUR).toISOString() }),
    ]);
    expect(groups.grading.map((item) => item.id)).toEqual(["cham"]);
    expect(groups.open.map((item) => item.id)).toEqual(["gan", "xa", "khonghan"]);
    expect(groups.closed.map((item) => item.id)).toEqual(["khoa"]);
  });
});

describe("classWork", () => {
  it("duyệt học sinh, chấm bài tập, chấm đề, rồi bài sắp hết hạn còn em chưa nộp", () => {
    const work = classWork({
      pendingMembers: 2,
      assignments: [
        bt("sap", { dueAt: new Date(NOW + 20 * HOUR).toISOString(), submittedCount: 4, gradedCount: 4 }),
        bt("cham", { submittedCount: 3 }),
      ],
      exams: [{ id: "d1", title: "Đề 1", pendingEssays: 1 }, { id: "d2", title: "Đề 2", pendingEssays: 0 }, { id: "d3", title: "Đề 3" }],
      now: NOW,
    });
    expect(work.map((item) => [item.kind, item.id, item.count])).toEqual([
      ["members", "members", 2], ["assignment", "cham", 3], ["exam", "d1", 1], ["due", "sap", 6],
    ]);
  });
  it("không nhắc bài còn xa hạn, đã khóa hoặc đã nộp đủ", () => {
    expect(classWork({
      pendingMembers: 0, exams: [], now: NOW,
      assignments: [
        bt("xa", { dueAt: new Date(NOW + 72 * HOUR).toISOString() }),
        bt("khoa", { dueAt: new Date(NOW + HOUR).toISOString(), status: "closed" }),
        bt("du", { dueAt: new Date(NOW + HOUR).toISOString(), submittedCount: 10, gradedCount: 10 }),
      ],
    })).toEqual([]);
  });
});

describe("searchStudents", () => {
  const rows = [{ fullName: "Trần Minh Anh", email: "ma@x.vn" }, { fullName: "Lê Gia Bảo", email: "bao@x.vn" }];
  it("tìm không dấu theo tên hoặc email", () => {
    expect(searchStudents(rows, " tran minh ")).toEqual([rows[0]]);
    expect(searchStudents(rows, "bao@")).toEqual([rows[1]]);
    expect(searchStudents(rows, "")).toEqual(rows);
  });
});

describe("quickDue", () => {
  it("trả giờ dạng ô datetime-local, 22:00 theo giờ máy", () => {
    expect(quickDue(0, NOW)).toBe("2026-12-26T22:00");
    expect(quickDue(7, NOW)).toBe("2027-01-02T22:00");
  });
  it("sau 22 giờ thì 'tối nay' chuyển sang tối mai", () => {
    expect(quickDue(0, new Date(2026, 11, 26, 22, 30).getTime())).toBe("2026-12-27T22:00");
  });
});
