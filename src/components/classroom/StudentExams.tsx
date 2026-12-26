"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, LockKeyhole } from "lucide-react";
import MathCover from "@/components/MathCover";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import type { ClassExamSummary } from "@/utils/classroomTypes";
import { groupClassExams } from "@/utils/studentExams";

const DAY = 86_400_000;
const SHOWN = 6;
const points = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const when = (value: string) => new Date(value).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

/** Dòng thời gian của một bài thi: điều em cần biết ngay lúc này. */
function When({ exam, now }: { exam: ClassExamSummary; now: number }) {
  if (exam.submitted) {
    return typeof exam.totalScore === "number"
      ? <span className="font-semibold text-emerald-800">Được {points(exam.totalScore)} điểm</span>
      : <span className="font-semibold text-violet-800">Đã nộp, chờ chấm</span>;
  }
  if (exam.status === "upcoming") {
    if (!exam.startTime) return <span>Chưa mở</span>;
    const wait = Date.parse(exam.startTime) - now;
    return <span>{now && wait > 0 ? `Mở sau ${duration(wait)} · ` : ""}<span className="whitespace-nowrap">lúc {when(exam.startTime)}</span></span>;
  }
  if (exam.status === "closed") return <span>{exam.endTime ? `Đã đóng ${when(exam.endTime)}` : "Đã đóng"}</span>;
  if (!exam.endTime) return <span>Không có hạn nộp</span>;
  const left = Date.parse(exam.endTime) - now;
  return <span className={now && left < DAY ? "font-semibold text-rose-700" : ""}>{now && left > 0 ? `Còn ${duration(left)} · ` : ""}<span className="whitespace-nowrap">hạn {when(exam.endTime)}</span></span>;
}

function ExamItem({ exam, now }: { exam: ClassExamSummary; now: number }) {
  const waiting = exam.status === "open" && !exam.submitted;
  const href = exam.submitted && exam.submissionId ? `/student/review/${exam.submissionId}` : waiting ? `/quiz/${exam.id}` : null;
  const essays = exam.partCounts?.p4 ?? 0;
  const box = "flex min-h-24 gap-4 overflow-hidden rounded-2xl border border-gray-200";
  // Lớp phủ của liên kết chính trùm cả thẻ; "Làm lại" nằm trên lớp phủ đó.
  const cover = "after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-600";
  return (
    <article className={`group relative ${box} ${href ? "bg-white transition-shadow hover:border-brand-300 hover:shadow-[var(--shadow-lift)]" : "bg-gray-50"}`}>
      {/* Cùng hình với bìa đề khi mở ra; bài đã làm thì chấm vàng nằm ở mức điểm. */}
      <span aria-hidden="true" className={`relative w-20 shrink-0 self-stretch overflow-hidden sm:w-28 ${href ? "" : "opacity-50 grayscale"}`}>
        <MathCover seed={exam.title} progress={exam.submitted && typeof exam.totalScore === "number" ? exam.totalScore / 10 : undefined} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-3 py-4 pr-4 sm:flex-row sm:items-center">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 text-base font-bold leading-6 text-gray-900">{exam.title}</span>
          <span className="mt-1 block text-sm leading-6 text-gray-600">{exam.questionCount} câu · {exam.duration ? `${exam.duration} phút` : "không giới hạn giờ"}{essays > 0 ? ` · có ${essays} câu tự luận` : ""}</span>
          <span className="block text-sm leading-6 text-gray-600"><When exam={exam} now={now} /></span>
        </span>
        {waiting && href ? <Link href={href} aria-label={`Làm bài: ${exam.title}`} className={`inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-xl bg-brand-700 px-5 text-[15px] font-bold text-white transition-colors group-hover:bg-brand-800 sm:self-center ${cover}`}>Làm bài<ArrowRight size={17} aria-hidden="true" /></Link>
          : href ? <span className="flex shrink-0 items-center gap-5">
            {exam.canRetake && <Link href={`/quiz/${exam.id}`} aria-label={`Làm lại: ${exam.title}`} className="relative z-10 order-last inline-flex min-h-11 items-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50 sm:order-first">Làm lại</Link>}
            <Link href={href} aria-label={`Xem lại: ${exam.title}`} className={`inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 ${cover}`}>Xem lại<ArrowRight size={15} aria-hidden="true" /></Link>
          </span>
          : <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-gray-600">{exam.status === "upcoming" ? <><CalendarClock size={15} aria-hidden="true" />Chưa mở</> : <><LockKeyhole size={15} aria-hidden="true" />Đã đóng</>}</span>}
      </span>
    </article>
  );
}

function Group({ title, note, exams, now }: { title: string; note?: string; exams: ClassExamSummary[]; now: number }) {
  const [all, setAll] = useState(false);
  if (!exams.length) return null;
  return (
    <section aria-label={title}>
      <h3 className="mb-2 px-1 text-sm font-bold text-gray-700">{title} <span className="font-semibold text-gray-500">({exams.length})</span></h3>
      {note && <p className="mb-2 px-1 text-sm text-gray-600">{note}</p>}
      <ul className="space-y-3">{(all ? exams : exams.slice(0, SHOWN)).map((exam) => <li key={exam.id}><ExamItem exam={exam} now={now} /></li>)}</ul>
      {exams.length > SHOWN && <button type="button" aria-expanded={all} onClick={() => setAll((value) => !value)} className="mt-2 min-h-12 w-full rounded-xl text-sm font-semibold text-brand-700 hover:bg-white">{all ? "Thu gọn" : `Xem thêm ${exams.length - SHOWN} bài`}</button>}
    </section>
  );
}

/** Tab Bài thi của học sinh: bài cần làm trước, bài đã làm sau. Cả thẻ là một nút bấm. */
export default function StudentExams({ exams }: { exams: ClassExamSummary[] }) {
  const now = useMinuteNow();
  const { todo, upcoming, done, missed } = groupClassExams(exams);
  return (
    <div className="space-y-6">
      {todo.length === 0 && <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base text-emerald-950">{done.length ? "Em đã làm hết các bài đang mở." : "Chưa có bài nào đang mở."}</p>}
      <Group title="Cần làm" exams={todo} now={now} />
      <Group title="Sắp mở" exams={upcoming} now={now} />
      <Group title="Đã làm" exams={done} now={now} />
      <Group title="Đã đóng, em chưa làm" note="Cần làm bù, em nhắn giáo viên mở lại." exams={missed} now={now} />
    </div>
  );
}
