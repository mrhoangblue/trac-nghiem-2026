import { describe, expect, it } from "vitest";
import { groupAssignments } from "@/utils/studentAssignments";

const item = (id: string, extra = {}) => ({ id, status: "open" as const, dueAt: null, createdAt: null, mySubmission: null, ...extra });
const sent = (submittedAt: string) => ({ id: "s", studentId: "h", studentName: "", studentEmail: "", files: [], note: "", submittedAt });

describe("chia nhóm bài tập của học sinh", () => {
  it("bài cần nộp: hạn gần nhất lên đầu, không hạn xếp cuối", () => {
    const groups = groupAssignments([item("khong-han"), item("xa", { dueAt: "2026-12-30T00:00:00Z" }), item("gan", { dueAt: "2026-12-27T00:00:00Z" })]);
    expect(groups.todo.map((x) => x.id)).toEqual(["gan", "xa", "khong-han"]);
  });
  it("bài đã nộp vẫn ở nhóm Đã nộp sau khi thầy khóa", () => {
    const groups = groupAssignments([item("cu", { status: "closed", mySubmission: sent("2026-12-01T00:00:00Z") }), item("moi", { mySubmission: sent("2026-12-20T00:00:00Z") })]);
    expect(groups.submitted.map((x) => x.id)).toEqual(["moi", "cu"]);
    expect(groups.missed).toEqual([]);
  });
  it("bài khóa mà chưa nộp nằm riêng", () => {
    const groups = groupAssignments([item("lo", { status: "closed" })]);
    expect(groups.missed.map((x) => x.id)).toEqual(["lo"]);
    expect(groups.todo).toEqual([]);
  });
});
