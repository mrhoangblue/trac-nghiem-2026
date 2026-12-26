"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, ChevronRight, ClipboardList, ClipboardPlus, FilePlus2, FileQuestion, Hourglass, Loader2, Megaphone, PenLine, UserPlus, type LucideIcon } from "lucide-react";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import { selectClassTab } from "@/components/classroom/ClassTabs";
import type { OverviewCourse } from "@/components/classroom/ClassOverview";
import { classWork, type ClassWorkItem } from "@/utils/teacherClass";
import type { ClassAssignmentView, ClassExamSummary } from "@/utils/classroomTypes";

const WORK: Record<ClassWorkItem["kind"], { icon: LucideIcon; tone: string; detail: (count: number) => string; action: string }> = {
  members: { icon: UserPlus, tone: "text-amber-700", detail: (count) => `${count} em đang chờ duyệt`, action: "Duyệt" },
  assignment: { icon: PenLine, tone: "text-violet-700", detail: (count) => `${count} bài nộp chưa chấm`, action: "Chấm bài" },
  exam: { icon: PenLine, tone: "text-violet-700", detail: (count) => `${count} bài tự luận chưa chấm`, action: "Chấm bài" },
  due: { icon: Hourglass, tone: "text-rose-700", detail: (count) => `${count} em chưa nộp`, action: "Xem" },
};

const quickClass = "flex min-h-14 items-center gap-2.5 rounded-2xl border border-gray-200 bg-white px-3.5 text-left text-sm font-semibold leading-5 text-gray-800 transition hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-800";
const actionClass = "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-gray-200 px-3.5 text-sm font-semibold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50";

/** Tab mở đầu lớp của giáo viên: việc phải xử lý trước, rồi tới bài đang diễn ra. */
export default function TeacherOverview({ classId, exams, assignments, assignmentsFailed, onRetryAssignments, courses, pendingMembers, announcements }: {
  classId: string;
  exams: ClassExamSummary[];
  /** null khi đang tải bài tập. */
  assignments: ClassAssignmentView[] | null;
  assignmentsFailed: boolean;
  onRetryAssignments: () => void;
  courses: OverviewCourse[];
  pendingMembers: number;
  announcements: ReactNode;
}) {
  const now = useMinuteNow();
  const work = classWork({ pendingMembers, assignments: assignments ?? [], exams, now });
  const running = [
    ...exams.filter((exam) => exam.status === "open").map((exam) => ({ key: `e${exam.id}`, title: exam.title, exam: true, due: exam.endTime, detail: `${exam.questionCount} câu`, href: `/admin/exam/${exam.id}?classId=${encodeURIComponent(classId)}` })),
    ...(assignments ?? []).filter((item) => item.status === "open").map((item) => ({ key: `a${item.id}`, title: item.title, exam: false, due: item.dueAt, detail: `${item.submittedCount ?? 0}/${item.totalStudents ?? 0} đã nộp`, href: `/teacher/classes/${classId}/assignments/${item.id}` })),
  ].sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));

  const workAction = (item: ClassWorkItem) => {
    const label = <>{WORK[item.kind].action}<ChevronRight size={15} aria-hidden="true" /></>;
    if (item.kind === "members") return <button type="button" onClick={() => selectClassTab("students")} className={actionClass}>{label}</button>;
    if (item.kind === "due") return <button type="button" onClick={() => selectClassTab("assignments")} className={actionClass}>{label}</button>;
    return <Link href={item.kind === "exam" ? `/admin/grade/${item.id}` : `/teacher/classes/${classId}/assignments/${item.id}`} className={actionClass}>{label}</Link>;
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <button type="button" onClick={() => selectClassTab("assignments", "moi")} className={quickClass}><ClipboardPlus size={19} aria-hidden="true" className="shrink-0 text-brand-600" />Giao bài tập</button>
        <Link href={`/admin/create-exam?classId=${encodeURIComponent(classId)}`} className={quickClass}><FilePlus2 size={19} aria-hidden="true" className="shrink-0 text-brand-600" />Tạo đề cho lớp</Link>
        <button type="button" onClick={() => selectClassTab("overview", "thong-bao")} className={quickClass}><Megaphone size={19} aria-hidden="true" className="shrink-0 text-brand-600" />Đăng thông báo</button>
        <button type="button" onClick={() => selectClassTab("students", "them")} className={quickClass}><UserPlus size={19} aria-hidden="true" className="shrink-0 text-brand-600" />Thêm học sinh</button>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="work-heading" className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-[var(--shadow-soft)]">
            <h2 id="work-heading" className="border-b border-gray-100 px-5 py-4 font-display text-base font-extrabold text-gray-900">Cần xử lý</h2>
            {assignmentsFailed && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-950">
                <p>Chưa tải được bài tập, danh sách này có thể thiếu.</p>
                <button type="button" onClick={onRetryAssignments} className="min-h-11 rounded-xl border border-amber-400 bg-white px-4">Thử lại</button>
              </div>
            )}
            {work.length > 0 ? (
              <ul className="divide-y divide-gray-100">
                {work.map((item) => {
                  const Icon = WORK[item.kind].icon;
                  const left = item.dueAt && now ? Date.parse(item.dueAt) - now : null;
                  return (
                    <li key={`${item.kind}-${item.id}`} className="flex items-center gap-3 px-5 py-3">
                      <Icon size={19} aria-hidden="true" className={`shrink-0 ${WORK[item.kind].tone}`} />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-[15px] font-bold leading-6 text-gray-900">{item.title}</p>
                        <p className="text-sm text-gray-600">{WORK[item.kind].detail(item.count)}{left !== null && left > 0 && <span className="font-semibold text-rose-700"> · còn {duration(left)}</span>}</p>
                      </div>
                      {workAction(item)}
                    </li>
                  );
                })}
              </ul>
            ) : assignments === null && !assignmentsFailed ? (
              <p role="status" className="flex items-center justify-center gap-2 px-5 py-8 text-sm text-gray-600"><Loader2 size={16} className="animate-spin" aria-hidden="true" />Đang tải…</p>
            ) : !assignmentsFailed && (
              <p className="flex items-center gap-2.5 px-5 py-5 text-sm text-gray-700"><CheckCircle2 size={19} aria-hidden="true" className="shrink-0 text-emerald-600" />Không có bài nào chờ chấm, không ai chờ duyệt.</p>
            )}
          </section>

          {running.length > 0 && (
            <section aria-labelledby="running-heading" className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-[var(--shadow-soft)]">
              <h2 id="running-heading" className="border-b border-gray-100 px-5 py-4 font-display text-base font-extrabold text-gray-900">Đang diễn ra</h2>
              <ul className="divide-y divide-gray-100">
                {running.map((item) => {
                  const left = item.due && now ? Date.parse(item.due) - now : null;
                  return (
                    <li key={item.key}>
                      <Link href={item.href} className="group flex min-h-16 items-center gap-3 px-5 py-2.5 transition hover:bg-gray-50">
                        {item.exam ? <FileQuestion size={19} aria-hidden="true" className="shrink-0 text-indigo-600" /> : <ClipboardList size={19} aria-hidden="true" className="shrink-0 text-amber-700" />}
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[15px] font-semibold leading-6 text-gray-900 group-hover:text-brand-700">{item.title}</span>
                          <span className="block text-sm text-gray-600">{item.exam ? "Bài thi" : "Bài tập"} · {item.detail}{left !== null ? ` · còn ${duration(left)}` : ""}</span>
                        </span>
                        <ChevronRight size={17} aria-hidden="true" className="shrink-0 text-gray-400" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {announcements}
        </div>

        <aside aria-labelledby="overview-courses" className="rounded-3xl border border-gray-200 bg-white py-4 shadow-[var(--shadow-soft)]">
          <div className="flex items-center justify-between gap-2 pl-5 pr-3">
            <h2 id="overview-courses" className="font-display text-base font-extrabold text-gray-900">Khóa học</h2>
            <button type="button" onClick={() => selectClassTab("courses")} className="inline-flex min-h-11 items-center gap-0.5 px-2 text-sm font-semibold text-brand-700 hover:underline">Tất cả<ChevronRight size={15} aria-hidden="true" /></button>
          </div>
          {courses.length === 0 ? <p className="px-5 pb-3 text-sm text-gray-600">Chưa có khóa học nào.</p> : (
            <ul>
              {courses.slice(0, 5).map((course) => (
                <li key={course.id}>
                  <Link href={course.href} className="flex min-h-14 items-center gap-3 px-5 py-2 hover:bg-gray-50">
                    <BookOpen size={17} aria-hidden="true" className="shrink-0 text-gray-500" />
                    <span className="min-w-0"><span className="line-clamp-2 text-sm font-semibold leading-5 text-gray-800">{course.title}</span><span className="block text-xs text-gray-600">{course.lessonCount} bài học</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
