import type { ClassAssignmentView } from "@/utils/classroomTypes";

type Item = Pick<ClassAssignmentView, "id" | "status" | "dueAt" | "createdAt" | "mySubmission">;
export interface AssignmentGroups<T> {
  /** Còn nhận bài, em chưa nộp: hạn gần nhất lên đầu. */
  todo: T[];
  /** Đã nộp, kể cả bài đã khóa: lần nộp mới nhất lên đầu. */
  submitted: T[];
  /** Đã khóa mà em chưa nộp. */
  missed: T[];
}

const time = (value: string | null | undefined, fallback: number) => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? fallback : parsed;
};

export function groupAssignments<T extends Item>(items: T[]): AssignmentGroups<T> {
  return {
    todo: items.filter((item) => item.status === "open" && !item.mySubmission)
      .sort((a, b) => time(a.dueAt, Infinity) === time(b.dueAt, Infinity) ? 0 : time(a.dueAt, Infinity) - time(b.dueAt, Infinity)),
    submitted: items.filter((item) => item.mySubmission)
      .sort((a, b) => time(b.mySubmission?.submittedAt, 0) - time(a.mySubmission?.submittedAt, 0)),
    missed: items.filter((item) => item.status !== "open" && !item.mySubmission)
      .sort((a, b) => time(b.dueAt ?? b.createdAt, 0) - time(a.dueAt ?? a.createdAt, 0)),
  };
}
