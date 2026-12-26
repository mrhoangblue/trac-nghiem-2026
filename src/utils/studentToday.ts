export interface TodayExam {
  id: string; title: string; classId: string; className: string;
  questionCount: number; duration: number;
  status: "upcoming" | "open" | "closed";
  endMillis: number | null; submittedAtMillis: number | null; submissionId: string | null;
  /** null khi còn chờ chấm. */
  total: number | null;
}
export interface TodayAssignment {
  id: string; title: string; classId: string; className: string;
  open: boolean; dueMillis: number | null; submittedAtMillis: number | null;
}
export interface TodaySource { exams: TodayExam[]; assignments: TodayAssignment[]; inProgress: Set<string> }

export interface TodoItem {
  id: string; kind: "exam" | "assignment"; title: string; className: string; detail: string;
  deadlineMillis: number | null; resume: boolean; href: string;
}
export interface TodayView {
  classCount: number;
  /** Lớp em đã xin vào, đang chờ giáo viên duyệt. Chỉ có khi em chưa vào lớp nào. */
  pendingClasses?: string[];
  todos: TodoItem[];
  recent: Array<{ id: string; title: string; total: number | null; href: string }>;
  /** Số bài đã nộp trong 7 ngày qua. */
  weekDone: number;
}

const NO_DEADLINE = Number.MAX_SAFE_INTEGER;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Gom việc chưa làm của mọi lớp thành một danh sách: làm dở trước, rồi hạn gần nhất. */
export function buildToday(source: TodaySource, now: number): Omit<TodayView, "classCount" | "pendingClasses"> {
  // Một đề có thể giao cho nhiều lớp mà học sinh cùng tham gia.
  const exams = [...new Map([...source.exams].reverse().map((exam) => [exam.id, exam])).values()].reverse();
  const todos: TodoItem[] = [
    ...exams.filter((exam) => exam.status === "open" && !exam.submissionId).map((exam) => ({
      id: exam.id, kind: "exam" as const, title: exam.title, className: exam.className,
      detail: `${exam.questionCount} câu${exam.duration ? ` · ${exam.duration} phút` : ""}`,
      deadlineMillis: exam.endMillis, resume: source.inProgress.has(exam.id), href: `/quiz/${exam.id}`,
    })),
    ...source.assignments.filter((item) => item.open && item.submittedAtMillis === null).map((item) => ({
      id: item.id, kind: "assignment" as const, title: item.title, className: item.className, detail: "Nộp ảnh hoặc PDF",
      deadlineMillis: item.dueMillis, resume: false, href: `/student/classes/${item.classId}?tab=assignments&bai=${item.id}`,
    })),
  ].sort((a, b) => Number(b.resume) - Number(a.resume) || (a.deadlineMillis ?? NO_DEADLINE) - (b.deadlineMillis ?? NO_DEADLINE));
  const inWeek = (value: number | null) => value !== null && now - value < WEEK_MS;
  return {
    todos,
    recent: exams.filter((exam) => exam.submissionId && exam.submittedAtMillis !== null)
      .sort((a, b) => (b.submittedAtMillis ?? 0) - (a.submittedAtMillis ?? 0)).slice(0, 3)
      .map((exam) => ({ id: exam.id, title: exam.title, total: exam.total, href: `/student/review/${exam.submissionId}` })),
    weekDone: exams.filter((exam) => inWeek(exam.submittedAtMillis)).length + source.assignments.filter((item) => inWeek(item.submittedAtMillis)).length,
  };
}
