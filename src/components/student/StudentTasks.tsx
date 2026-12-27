"use client";

import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ClipboardList, FileQuestion, Hourglass } from "lucide-react";
import MathCover from "@/components/MathCover";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import { COVER_TONES, coverOf } from "@/utils/mathCover";
import { deadlineDay } from "@/utils/studentToday";

export interface StudentTask {
  key: string;
  kind: "exam" | "assignment";
  title: string;
  /** Tên lớp hoặc loại bài, đứng trước số câu, thời gian. */
  meta: string;
  deadline: number | null;
  action: string;
  /** Mã lớp: quyết định màu và đồ thị. */
  seed: string;
  href?: string;
  onSelect?: () => void;
}

const SHOWN = 4;
const DAY = 86_400_000;
const clock = (millis: number) => new Date(millis).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

function Target({ task, className, children }: { task: StudentTask; className: string; children: ReactNode }) {
  return task.href
    ? <Link href={task.href} className={className}>{children}</Link>
    : <button type="button" onClick={task.onSelect} className={`${className} w-full text-left`}>{children}</button>;
}

/** Một việc nên làm trước, to và rõ; các việc còn lại là hàng gọn bên dưới. Cả khối đều bấm được. */
export default function StudentTasks({ tasks }: { tasks: StudentTask[] }) {
  const now = useMinuteNow();
  const [all, setAll] = useState(false);
  const [first, ...others] = tasks;
  if (!first) return null;
  // Các việc sau xếp theo ngày hết hạn, như một tờ lịch.
  const rest = [...others].sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
  const left = (task: StudentTask) => (task.deadline && now ? task.deadline - now : null);
  const firstLeft = left(first);
  const shown = all ? rest : rest.slice(0, SHOWN);
  return (
    <div className="space-y-3">
      <Target task={first} className="group relative block overflow-hidden rounded-3xl text-white shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-brand-600">
        <MathCover seed={first.seed} place="right" />
        <span className="relative flex min-h-48 flex-col p-5 sm:min-h-52 sm:p-7">
          <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
            <span>Làm trước</span>
            {firstLeft !== null && firstLeft > 0 && <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${firstLeft < DAY ? "bg-amber-300 text-amber-950" : "bg-black/20"}`}><Hourglass size={14} aria-hidden="true" />Còn {duration(firstLeft)}</span>}
          </span>
          <span className="mt-3 line-clamp-3 max-w-2xl font-display text-2xl font-extrabold leading-[1.25] tracking-tight sm:text-3xl sm:leading-[1.2]">{first.title}</span>
          <span className="mt-2 text-sm leading-6 text-white/90">{first.meta}</span>
          <span className="mt-auto pt-5"><span className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 text-base font-bold text-gray-900">{first.action}<ArrowRight size={18} aria-hidden="true" className="transition-transform group-hover:translate-x-1" /></span></span>
        </span>
      </Target>

      {rest.length > 0 && (
        <div className="overflow-hidden rounded-3xl border border-gray-200 bg-white">
          <ul className="divide-y divide-gray-100">
            {shown.map((task, index) => {
              const day = now ? deadlineDay(task.deadline, now) : "";
              const newDay = day !== "" && (index === 0 || day !== deadlineDay(shown[index - 1].deadline, now));
              const remaining = left(task);
              const tone = COVER_TONES[coverOf(task.seed).tone];
              const Icon = task.kind === "exam" ? FileQuestion : ClipboardList;
              return (
                <Fragment key={task.key}>
                {newDay && <li className="bg-gray-50 px-4 py-2 text-[13px] font-bold text-gray-700 sm:px-5">{day}</li>}
                <li>
                  <Target task={task} className="flex min-h-[4.5rem] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-gray-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brand-600 sm:px-5">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: tone.soft, color: tone.ink }}><Icon size={20} aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[15px] font-bold leading-6 text-gray-900">{task.title}</span>
                      <span className="block text-[13px] leading-5 text-gray-600">{task.meta}{remaining !== null && remaining > 0 && <> · {remaining < DAY ? <span className="font-semibold text-danger-700">còn {duration(remaining)}</span> : `hạn ${clock(task.deadline!)}`}</>}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-brand-700">{task.action}<ArrowRight size={15} aria-hidden="true" /></span>
                  </Target>
                </li>
                </Fragment>
              );
            })}
          </ul>
          {rest.length > SHOWN && <button type="button" onClick={() => setAll((value) => !value)} aria-expanded={all} className="min-h-12 w-full border-t border-gray-100 text-sm font-semibold text-brand-700 hover:bg-gray-50">{all ? "Thu gọn" : `Xem thêm ${rest.length - SHOWN} bài`}</button>}
        </div>
      )}
    </div>
  );
}
