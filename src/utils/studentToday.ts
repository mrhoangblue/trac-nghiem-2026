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
  id: string; kind: "exam" | "assignment"; title: string; classId: string; className: string; detail: string;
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
  /** Số bài nộp mỗi ngày trong 7 ngày (giờ Việt Nam), hôm nay đứng cuối. */
  week: number[];
}

const NO_DEADLINE = Number.MAX_SAFE_INTEGER;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Số thứ tự ngày theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */
const vnDay = (value: number) => Math.floor((value + 7 * 60 * 60 * 1000) / DAY_MS);

/** Gom việc chưa làm của mọi lớp thành một danh sách: làm dở trước, rồi hạn gần nhất. */
export function buildToday(source: TodaySource, now: number): Omit<TodayView, "classCount" | "pendingClasses"> {
  // Một đề có thể giao cho nhiều lớp mà học sinh cùng tham gia.
  const exams = [...new Map([...source.exams].reverse().map((exam) => [exam.id, exam])).values()].reverse();
  const todos: TodoItem[] = [
    ...exams.filter((exam) => exam.status === "open" && !exam.submissionId).map((exam) => ({
      id: exam.id, kind: "exam" as const, title: exam.title, classId: exam.classId, className: exam.className,
      detail: `${exam.questionCount} câu${exam.duration ? ` · ${exam.duration} phút` : ""}`,
      deadlineMillis: exam.endMillis, resume: source.inProgress.has(exam.id), href: `/quiz/${exam.id}`,
    })),
    ...source.assignments.filter((item) => item.open && item.submittedAtMillis === null).map((item) => ({
      id: item.id, kind: "assignment" as const, title: item.title, classId: item.classId, className: item.className, detail: "Nộp ảnh hoặc PDF",
      deadlineMillis: item.dueMillis, resume: false, href: `/student/classes/${item.classId}?tab=assignments&bai=${item.id}`,
    })),
  ].sort((a, b) => Number(b.resume) - Number(a.resume) || (a.deadlineMillis ?? NO_DEADLINE) - (b.deadlineMillis ?? NO_DEADLINE));
  const inWeek = (value: number | null) => value !== null && now - value < WEEK_MS;
  const week = Array<number>(7).fill(0);
  for (const item of [...exams, ...source.assignments]) {
    if (item.submittedAtMillis === null) continue;
    const ago = vnDay(now) - vnDay(item.submittedAtMillis);
    if (ago >= 0 && ago < 7) week[6 - ago] += 1;
  }
  return {
    todos,
    week,
    recent: exams.filter((exam) => exam.submissionId && exam.submittedAtMillis !== null)
      .sort((a, b) => (b.submittedAtMillis ?? 0) - (a.submittedAtMillis ?? 0)).slice(0, 3)
      .map((exam) => ({ id: exam.id, title: exam.title, total: exam.total, href: `/student/review/${exam.submissionId}` })),
    weekDone: exams.filter((exam) => inWeek(exam.submittedAtMillis)).length + source.assignments.filter((item) => inWeek(item.submittedAtMillis)).length,
  };
}
