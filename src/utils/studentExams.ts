import type { ClassExamSummary } from "@/utils/classroomTypes";

type Item = Pick<ClassExamSummary, "status" | "startTime" | "endTime" | "createdAt" | "submitted">;
export interface ExamGroups<T> {
  /** Đang mở, em chưa làm: hạn gần nhất lên đầu. */
  todo: T[];
  /** Chưa tới giờ: mở sớm nhất lên đầu. */
  upcoming: T[];
  /** Đã nộp ít nhất một lần, kể cả đề đã đóng: đề mới giao lên đầu. */
  done: T[];
  /** Đã đóng mà em chưa làm. */
  missed: T[];
}

const time = (value: string | null, fallback: number) => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? fallback : parsed;
};
const LAST = Number.MAX_SAFE_INTEGER;

export function groupClassExams<T extends Item>(exams: T[]): ExamGroups<T> {
  const waiting = exams.filter((exam) => !exam.submitted);
  return {
    todo: waiting.filter((exam) => exam.status === "open").sort((a, b) => time(a.endTime, LAST) - time(b.endTime, LAST)),
    upcoming: waiting.filter((exam) => exam.status === "upcoming").sort((a, b) => time(a.startTime, LAST) - time(b.startTime, LAST)),
    done: exams.filter((exam) => exam.submitted).sort((a, b) => time(b.createdAt, 0) - time(a.createdAt, 0)),
    missed: waiting.filter((exam) => exam.status === "closed").sort((a, b) => time(b.endTime ?? b.createdAt, 0) - time(a.endTime ?? a.createdAt, 0)),
  };
}
