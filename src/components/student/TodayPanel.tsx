"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronRight, ClipboardList, FileQuestion, GraduationCap, Hourglass, RotateCcw } from "lucide-react";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import { useAuth } from "@/lib/AuthContext";
import { useStudentView } from "@/lib/useStudentView";
import { readView, writeView } from "@/lib/viewCache";
import type { TodayView } from "@/utils/studentToday";

const SHOWN = 4;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Màn mở đầu của học sinh: hôm nay cần làm gì, bài nào vừa có điểm. */
export default function TodayPanel() {
  const { user, userProfile } = useAuth();
  const { preview } = useStudentView();
  const now = useMinuteNow();
  const [data, setData] = useState<TodayView | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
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
      void load();
    });
  }, [user, cacheKey, load]);

  const firstName = (userProfile?.fullName ?? "").trim().split(/\s+/).pop() ?? "";
  const todos = data?.todos ?? [];
  const waiting = data?.classCount === 0 && (data.pendingClasses?.length ?? 0) > 0;
  const summary = !data ? "Đang xem các lớp của em…"
    : waiting ? "Yêu cầu vào lớp của em đã gửi."
    : data.classCount === 0 ? "Vào lớp để nhận bài từ giáo viên."
    : todos.length === 0 ? "Em đã làm hết bài được giao."
    : `Em còn ${todos.length} bài cần làm${data.weekDone ? `, tuần này đã nộp ${data.weekDone} bài` : ""}.`;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-6 sm:px-8 sm:pt-10">
      <header>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">Chào {firstName || "em"}</h1>
        <p role="status" className="mt-1 text-base text-gray-600">{summary}</p>
      </header>

      {failed && !data ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4">
          <p className="text-sm font-semibold text-danger-700">Chưa tải được bài của em. Kiểm tra mạng rồi thử lại.</p>
          <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-danger-200 bg-white px-4 text-sm font-semibold text-danger-700"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
        </div>
      ) : (
        <div className={`grid items-start gap-5 ${data && data.recent.length > 0 ? "xl:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
          <section aria-label="Việc cần làm" className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-[var(--shadow-soft)]">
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
              <>
                <ul className="divide-y divide-gray-100">
                  {(all ? todos : todos.slice(0, SHOWN)).map((item, index) => {
                    const left = item.deadlineMillis && now ? item.deadlineMillis - now : null;
                    const Icon = item.kind === "exam" ? FileQuestion : ClipboardList;
                    return (
                      <li key={`${item.kind}-${item.id}`}>
                        <Link href={item.href} className="group flex min-h-[4.5rem] items-center gap-3 px-4 py-3 transition hover:bg-indigo-50/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 sm:px-5">
                          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${item.kind === "exam" ? "bg-indigo-50 text-indigo-600" : "bg-amber-50 text-amber-700"}`}><Icon size={20} aria-hidden="true" /></span>
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-[15px] font-bold leading-5 text-gray-900">{item.title}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-600">
                              <span>{item.className} · {item.detail}</span>
                              {left !== null && left > 0 && <span className={`inline-flex items-center gap-1 font-semibold ${left < 86_400_000 ? "text-rose-700" : "text-emerald-700"}`}><Hourglass size={12} aria-hidden="true" />Còn {duration(left)}</span>}
                            </span>
                          </span>
                          <span className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold ${index === 0 ? "bg-indigo-600 text-white" : "bg-indigo-50 text-indigo-700"}`}>
                            {item.resume ? "Làm tiếp" : item.kind === "exam" ? "Làm bài" : "Nộp bài"}<ArrowRight size={15} className="hidden sm:block" aria-hidden="true" />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {todos.length > SHOWN && <button type="button" onClick={() => setAll((value) => !value)} aria-expanded={all} className="min-h-12 w-full border-t border-gray-100 text-sm font-semibold text-brand-700 hover:bg-gray-50">{all ? "Thu gọn" : `Xem thêm ${todos.length - SHOWN} bài`}</button>}
              </>
            )}
          </section>

          <div className="space-y-5">
            {data && data.recent.length > 0 && (
              <section aria-labelledby="recent-title" className="rounded-3xl border border-gray-200 bg-white p-4 shadow-[var(--shadow-soft)]">
                <h2 id="recent-title" className="px-1 font-display text-base font-extrabold text-gray-900">Kết quả gần đây</h2>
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
