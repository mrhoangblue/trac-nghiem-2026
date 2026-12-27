import type { ClassAssignmentView } from "@/utils/classroomTypes";
import { foldText } from "@/utils/examResultStats";

const DUE_SOON_MS = 48 * 60 * 60 * 1000;
const dueTime = (item: { dueAt: string | null }) => (item.dueAt ? Date.parse(item.dueAt) : Infinity);

/** Số bài đã nộp mà giáo viên chưa công bố điểm. */
export function ungraded(item: ClassAssignmentView): number {
  return Math.max(0, (item.submittedCount ?? 0) - (item.gradedCount ?? 0));
}

/** Nhóm bài tập theo việc giáo viên phải làm: chấm, theo dõi, xong. */
export function groupAssignments(items: ClassAssignmentView[]) {
  const byDue = (a: ClassAssignmentView, b: ClassAssignmentView) => {
    const [x, y] = [dueTime(a), dueTime(b)];
    return x === y ? 0 : x < y ? -1 : 1;
  };
  const rest = items.filter((item) => ungraded(item) === 0);
  return {
    grading: items.filter((item) => ungraded(item) > 0).sort(byDue),
    open: rest.filter((item) => item.status === "open").sort(byDue),
    closed: rest.filter((item) => item.status === "closed"),
  };
}

export interface ClassWorkItem {
  kind: "members" | "assignment" | "exam" | "due";
  id: string;
  title: string;
  count: number;
  dueAt?: string | null;
}

/** Việc giáo viên cần xử lý trong một lớp, việc học sinh đang chờ xếp trước. */
export function classWork({ pendingMembers, assignments, exams, now }: {
  pendingMembers: number;
  assignments: ClassAssignmentView[];
  exams: Array<{ id: string; title: string; pendingEssays?: number }>;
  now: number;
}): ClassWorkItem[] {
  const missing = (item: ClassAssignmentView) => (item.totalStudents ?? 0) - (item.submittedCount ?? 0);
  return [
    ...(pendingMembers > 0 ? [{ kind: "members" as const, id: "members", title: "Học sinh xin vào lớp", count: pendingMembers }] : []),
    ...groupAssignments(assignments).grading.map((item) => ({ kind: "assignment" as const, id: item.id, title: item.title, count: ungraded(item) })),
    ...exams.filter((exam) => (exam.pendingEssays ?? 0) > 0).map((exam) => ({ kind: "exam" as const, id: exam.id, title: exam.title, count: exam.pendingEssays ?? 0 })),
    ...assignments
      .filter((item) => item.status === "open" && missing(item) > 0 && dueTime(item) >= now && dueTime(item) - now <= DUE_SOON_MS)
      .sort((a, b) => dueTime(a) - dueTime(b))
      .map((item) => ({ kind: "due" as const, id: item.id, title: item.title, count: missing(item), dueAt: item.dueAt })),
  ];
}

export function searchStudents<T extends { fullName: string; email: string; number?: string }>(rows: T[], query: string): T[] {
  const needle = foldText(query.trim());
  return needle ? rows.filter((row) => foldText(`${row.fullName} ${row.email} ${row.number ?? ""}`).includes(needle)) : rows;
}

/** Giá trị cho ô datetime-local (giờ của máy). */
export function toLocalInput(time: number): string {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Hạn nộp chọn nhanh: 22:00 sau `days` ngày. */
export function quickDue(days: number, now: number): string {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  date.setHours(22, 0, 0, 0);
  if (date.getTime() <= now) date.setDate(date.getDate() + 1);
  return toLocalInput(date.getTime());
}
