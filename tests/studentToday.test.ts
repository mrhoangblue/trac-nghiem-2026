import { describe, expect, test } from "vitest";
import { buildToday, deadlineDay, type TodaySource } from "@/utils/studentToday";

const now = Date.parse("2026-12-24T03:00:00Z");
const base: TodaySource = { exams: [], assignments: [], inProgress: new Set() };
const exam = (id: string, extra = {}) => ({ id, title: id, classId: "c", className: "12A", questionCount: 10, duration: 45, status: "open" as const, endMillis: null, submittedAtMillis: null, submissionId: null, total: null, ...extra });
const task = (id: string, extra = {}) => ({ id, title: id, classId: "c", className: "12A", open: true, dueMillis: null, submittedAtMillis: null, ...extra });

describe("việc hôm nay của học sinh", () => {
  test("bài đang làm dở lên đầu, rồi tới hạn gần nhất, không hạn xếp cuối", () => {
    const today = buildToday({ ...base, exams: [exam("khong-han"), exam("mai", { endMillis: now + 86_400_000 }), exam("do")], assignments: [task("chieu", { dueMillis: now + 3_600_000 })], inProgress: new Set(["do"]) }, now);
    expect(today.todos.map((item) => item.id)).toEqual(["do", "chieu", "mai", "khong-han"]);
    expect(today.todos[0]).toMatchObject({ resume: true, href: "/quiz/do" });
    expect(today.todos[1].href).toBe("/student/classes/c?tab=assignments&bai=chieu");
  });
  test("bỏ bài đã nộp, đã đóng hoặc chưa mở; đề giao hai lớp chỉ hiện một lần", () => {
    const today = buildToday({ ...base, exams: [exam("a"), exam("a", { classId: "d" }), exam("nop", { submittedAtMillis: now - 1, submissionId: "s" }), exam("dong", { status: "closed" }), exam("sap", { status: "upcoming" })], assignments: [task("t", { submittedAtMillis: now }), task("khoa", { open: false })] }, now);
    expect(today.todos.map((item) => item.id)).toEqual(["a"]);
  });
  test("đếm bài nộp trong 7 ngày và lấy 3 kết quả mới nhất, bài chờ chấm không kèm điểm", () => {
    const done = (id: string, days: number, total: number | null) => exam(id, { submittedAtMillis: now - days * 86_400_000, submissionId: `s-${id}`, total });
    const today = buildToday({ ...base, exams: [done("cu", 30, 5), done("x", 1, 8.5), done("y", 2, null), done("z", 3, 7)], assignments: [task("t", { submittedAtMillis: now - 1000 })] }, now);
    expect(today.weekDone).toBe(4);
    expect(today.recent.map((item) => [item.id, item.total])).toEqual([["x", 8.5], ["y", null], ["z", 7]]);
    expect(today.recent[0].href).toBe("/student/review/s-x");
  });
  test("bảy ngày gần đây tính theo ngày Việt Nam, hôm nay đứng cuối", () => {
    // 10 giờ sáng 24/12 giờ Việt Nam; 23 giờ hôm trước theo giờ quốc tế đã là 24/12 ở Việt Nam.
    const at = (iso: string, id: string) => task(id, { submittedAtMillis: Date.parse(iso) });
    const today = buildToday({ ...base, assignments: [at("2026-12-23T23:00:00Z", "a"), at("2026-12-23T16:59:00Z", "b"), at("2026-12-18T01:00:00Z", "c"), at("2026-12-17T01:00:00Z", "cu")] }, now);
    expect(today.week).toEqual([1, 0, 0, 0, 0, 1, 1]);
  });
  test("việc cần làm kèm mã lớp để tô đúng màu lớp", () => {
    expect(buildToday({ ...base, assignments: [task("t")] }, now).todos[0].classId).toBe("c");
  });
});

test("việc xếp theo ngày hết hạn ở Việt Nam", () => {
  const at = (iso: string) => deadlineDay(Date.parse(iso), now);
  expect(at("2026-12-24T16:59:00Z")).toBe("Hôm nay");
  expect(at("2026-12-24T17:00:00Z")).toBe("Ngày mai");
  expect(at("2026-12-27T05:00:00Z")).toBe("Chủ nhật, 27-12");
  expect(at("2026-12-30T05:00:00Z")).toBe("Thứ Tư, 30-12");
  expect(deadlineDay(null, now)).toBe("Không có hạn");
});
