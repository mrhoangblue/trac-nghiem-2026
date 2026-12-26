"use client";

import type { ReactNode } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import StudentTasks, { type StudentTask } from "@/components/student/StudentTasks";
import StudentCourseList, { type StudentCourse } from "@/components/classroom/StudentCourseList";
import { selectClassTab } from "@/components/classroom/ClassTabs";
import type { ClassAssignmentView, ClassExamSummary } from "@/utils/classroomTypes";

/** Dùng cho Tổng quan của giáo viên. */
export interface OverviewCourse {
  id: string;
  title: string;
  href: string;
  coverImageUrl?: string;
  lessonCount: number;
  progressPercent: number;
}

const parse = (value: string | null | undefined) => {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? null : time;
};

/** Tab mở đầu của lớp phía học sinh: làm gì trước, thông báo, học tiếp chương nào. */
export default function ClassOverview({ classId, exams, assignments, assignmentsFailed = false, onRetryAssignments, courses, announcements }: {
  classId: string;
  exams: ClassExamSummary[];
  /** null khi đang tải bài tập. */
  assignments: ClassAssignmentView[] | null;
  /** Không tải được bài tập: phải nói rõ, đừng để em tưởng đã hết việc. */
  assignmentsFailed?: boolean;
  onRetryAssignments?: () => void;
  /** Đã xếp: đang học dở trước. */
  courses: StudentCourse[];
  announcements: ReactNode;
}) {
  const tasks: StudentTask[] = [
    ...exams.filter((exam) => exam.status === "open" && !exam.submitted).map((exam) => ({
      key: `exam-${exam.id}`, kind: "exam" as const, seed: classId, title: exam.title, deadline: parse(exam.endTime),
      meta: `Bài thi · ${exam.questionCount} câu${exam.duration ? ` · ${exam.duration} phút` : ""}`, action: "Làm bài", href: `/quiz/${exam.id}`,
    })),
    ...(assignments ?? []).filter((item) => item.status === "open" && !item.mySubmission).map((item) => ({
      key: `assignment-${item.id}`, kind: "assignment" as const, seed: classId, title: item.title, deadline: parse(item.dueAt),
      meta: "Bài tập · nộp ảnh hoặc PDF", action: "Nộp bài", onSelect: () => selectClassTab("assignments", item.id),
    })),
  ].sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
  const learning = courses.filter((course) => course.total > 0 && course.done < course.total).slice(0, 3);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-6">
        <section aria-label="Việc cần làm" className="space-y-3">
          {assignmentsFailed && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-950">
              <p>Chưa tải được danh sách bài tập. Có thể còn bài em chưa thấy.</p>
              <button type="button" onClick={onRetryAssignments} className="min-h-11 rounded-xl border border-amber-400 bg-white px-4">Thử lại</button>
            </div>
          )}
          {tasks.length > 0 ? <StudentTasks tasks={tasks} />
            : assignmentsFailed ? null
            : assignments === null ? <p role="status" className="flex min-h-48 items-center justify-center gap-2 rounded-3xl bg-white text-sm text-gray-600"><Loader2 size={16} className="animate-spin" aria-hidden="true" />Đang xem bài của lớp…</p>
            : (
              <div className="flex items-center gap-4 rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-6">
                <CheckCircle2 size={32} className="shrink-0 text-emerald-700" aria-hidden="true" />
                <p className="text-base leading-7 text-emerald-950"><b>Em đã làm hết bài của lớp.</b>{learning.length > 0 && " Học tiếp một chương nhé."}</p>
              </div>
            )}
        </section>
        {announcements}
      </div>
      {learning.length > 0 && (
        <aside aria-labelledby="continue-heading" className="lg:sticky lg:top-[9.5rem]">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 id="continue-heading" className="font-display text-lg font-extrabold text-gray-900">Học tiếp</h2>
            <button type="button" onClick={() => selectClassTab("courses")} className="min-h-11 px-1 text-sm font-semibold text-brand-700 hover:underline">Tất cả chương</button>
          </div>
          <StudentCourseList courses={learning} narrow />
        </aside>
      )}
    </div>
  );
}
