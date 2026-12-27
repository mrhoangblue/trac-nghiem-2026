"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, GraduationCap, Hourglass, RotateCcw } from "lucide-react";
import StudentCourseList from "@/components/classroom/StudentCourseList";
import PetGreeting from "@/components/student/PetGreeting";
import PracticeCard from "@/components/student/PracticeCard";
import StudentTasks, { type StudentTask } from "@/components/student/StudentTasks";
import { useAuth } from "@/lib/AuthContext";
import { useStudentView } from "@/lib/useStudentView";
import { readView, recallCourse, writeView, type LastCourse } from "@/lib/viewCache";
import type { TodayView } from "@/utils/studentToday";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Bảy ngày gần đây: ngày nào có nộp bài thì sáng lên. Không tính chuỗi ngày để em không thấy bị phạt khi nghỉ. */
function WeekStrip({ week }: { week: number[] }) {
  const total = week.reduce((sum, value) => sum + value, 0);
  // Thứ của hôm nay theo giờ Việt Nam.
  const [today] = useState(() => new Date(Date.now() + 7 * 3_600_000).getUTCDay());
  return (
    <section aria-label="Bảy ngày qua" className="rounded-3xl border border-gray-200 bg-white p-4">
      <p className="px-1 text-sm text-gray-700">{total > 0 ? <>Bảy ngày qua em nộp <b className="text-gray-900">{total} bài</b>.</> : "Bảy ngày qua em chưa nộp bài nào."}</p>
      <ol className="mt-3 grid grid-cols-7 gap-1 text-center">
        {week.map((count, index) => (
          <li key={index}>
            <span className={`mx-auto grid h-9 w-9 place-items-center rounded-full text-sm font-bold tabular-nums ${count > 0 ? "bg-amber-300 text-amber-950" : index === 6 ? "border-2 border-dashed border-gray-300 text-gray-500" : "bg-gray-100 text-gray-500"}`}>{count > 0 ? count : ""}</span>
            <span className={`mt-1 block text-xs ${index === 6 ? "font-bold text-gray-900" : "text-gray-600"}`}>{index === 6 ? "Nay" : WEEKDAYS[(today + 1 + index) % 7]}</span>
            <span className="sr-only">{count} bài</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Màn mở đầu của học sinh: hôm nay cần làm gì, bài nào vừa có điểm. */
export default function TodayPanel() {
  const { user, userProfile } = useAuth();
  const { preview } = useStudentView();
  const [data, setData] = useState<TodayView | null>(null);
  const [failed, setFailed] = useState(false);
  const [course, setCourse] = useState<LastCourse | null>(null);
  const cacheKey = preview ? "today:preview" : "today";

  const load = useCallback(async () => {
    if (!user) return;
    setFailed(false);
    try {
      const response = await fetch(`/api/student/today${preview ? "?preview=student" : ""}`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
      if (!response.ok) throw new Error("LOAD_FAILED");
      const next = await response.json() as TodayView;
      setData(next);
      writeView(user.uid, cacheKey, next);
    } catch {
      setFailed(true);
    }
  }, [user, preview, cacheKey]);

  useEffect(() => {
    if (!user) return;
    queueMicrotask(() => {
      const cached = readView<TodayView>(user.uid, cacheKey);
      if (cached) setData(cached);
      const last = preview ? null : recallCourse(user.uid);
      setCourse(last && last.done < last.total ? last : null);
      void load();
    });
  }, [user, preview, cacheKey, load]);

  const firstName = (userProfile?.fullName ?? "").trim().split(/\s+/).pop() ?? "";
  const todos = data?.todos ?? [];
  const waiting = data?.classCount === 0 && (data.pendingClasses?.length ?? 0) > 0;
  const tasks: StudentTask[] = todos.map((item) => ({
    key: `${item.kind}-${item.id}`, kind: item.kind, title: item.title, meta: `${item.className} · ${item.detail}`, deadline: item.deadlineMillis,
    action: item.resume ? "Làm tiếp" : item.kind === "exam" ? "Làm bài" : "Nộp bài", seed: item.classId || item.id, href: item.href,
  }));
  const week = data?.week ?? [];
  const summary = !data ? "Đang xem các lớp của em…"
    : waiting ? "Yêu cầu vào lớp của em đã gửi."
    : data.classCount === 0 ? "Vào lớp để nhận bài từ giáo viên."
    : todos.length === 0 ? "Em đã làm hết bài được giao."
    : `Em còn ${todos.length} bài cần làm.`;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-6 sm:px-8 sm:pt-10">
      <header className="flex min-h-20 items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">Chào {firstName || "em"}</h1>
          <p role="status" className="mt-1 text-base text-gray-600">{summary}</p>
        </div>
        {data?.pet && <PetGreeting pet={data.pet} />}
      </header>

      {failed && !data ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4">
          <p className="text-sm font-semibold text-danger-700">Chưa tải được bài của em. Kiểm tra mạng rồi thử lại.</p>
          <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-danger-200 bg-white px-4 text-sm font-semibold text-danger-700"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
        </div>
      ) : (
        <div className={`grid items-start gap-5 ${data && (data.recent.length > 0 || course) ? "lg:grid-cols-[minmax(0,1fr)_21rem]" : ""}`}>
          <section aria-label="Việc cần làm" className={todos.length > 0 ? "" : "overflow-hidden rounded-3xl border border-gray-200 bg-white"}>
            {!data ? (
              <div aria-hidden="true" className="space-y-3 p-4 motion-safe:animate-pulse">{[0, 1, 2].map((item) => <div key={item} className="h-16 rounded-2xl bg-gray-100" />)}</div>
            ) : waiting ? (
              <div className="px-5 py-8 text-center">
                <Hourglass size={36} className="mx-auto text-amber-600" aria-hidden="true" />
                <p className="mt-3 font-semibold text-gray-900">Đang chờ giáo viên duyệt vào {data.pendingClasses?.join(", ")}</p>
                <p className="mt-1 text-sm text-gray-600">Được duyệt là bài của lớp hiện ở đây. Trong lúc chờ, em luyện đề bên dưới nhé.</p>
              </div>
            ) : data.classCount === 0 ? (
              <div className="px-5 py-8 text-center">
                <GraduationCap size={36} className="mx-auto text-indigo-500" aria-hidden="true" />
                <p className="mt-3 font-semibold text-gray-900">Em chưa vào lớp nào</p>
                <p className="mt-1 text-sm text-gray-600">Nhập mã lớp giáo viên gửi, hoặc luyện đề tự do ngay bên dưới.</p>
                <Link href="/student/classes" className="edu-btn mt-4 inline-flex min-h-12 items-center rounded-xl px-5 text-sm font-semibold text-white">Nhập mã lớp</Link>
              </div>
            ) : todos.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <CheckCircle2 size={36} className="mx-auto text-emerald-600" aria-hidden="true" />
                <p className="mt-3 font-semibold text-gray-900">Không còn bài nào phải làm</p>
                <p className="mt-1 text-sm text-gray-600">Thử một đề trong kho bên dưới để giữ nhịp nhé.</p>
              </div>
            ) : (
              <StudentTasks tasks={tasks} />
            )}
          </section>

          <div className="space-y-5">
            {data && data.recent.length > 0 && <PracticeCard ready={data.practice?.ready ?? null} />}
            {data && course && (
              <section aria-labelledby="continue-title">
                <h2 id="continue-title" className="mb-2 px-1 font-display text-lg font-extrabold text-gray-900">Học tiếp</h2>
                <StudentCourseList courses={[course]} narrow />
              </section>
            )}
            {data && data.classCount > 0 && week.length === 7 && <WeekStrip week={week} />}
            {data && data.recent.length > 0 && (
              <section aria-labelledby="recent-title" className="rounded-3xl border border-gray-200 bg-white p-4">
                <h2 id="recent-title" className="px-1 font-display text-lg font-extrabold text-gray-900">Kết quả gần đây</h2>
                <ul className="mt-1">
                  {data.recent.map((item) => (
                    <li key={item.id}>
                      <Link href={item.href} className="flex min-h-12 items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-gray-50">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800">{item.title}</span>
                        {item.total === null ? <span className="text-xs font-semibold text-violet-700">Chờ chấm</span> : <span className="font-display text-lg font-extrabold tabular-nums text-indigo-700">{fmt(item.total)}</span>}
                        <ChevronRight size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
