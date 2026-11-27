"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import StateIcon from "@/components/StateIcon";
import type { ParentReport } from "@/lib/parentReport";

const fmt = (value: number | null) => value === null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const STATUS = { none: "Chưa nộp", pending: "Chờ chấm", scored: "" } as const;

export default function ParentReportPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<{ report: ParentReport | null; status: "loading" | "missing" | "failed" | "ok" }>({ report: null, status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/parent-report/${encodeURIComponent(token)}`, { cache: "no-store", referrerPolicy: "no-referrer" });
        if (cancelled) return;
        if (response.status === 404) { setState({ report: null, status: "missing" }); return; }
        const payload = await response.json().catch(() => null) as { report?: ParentReport } | null;
        setState(response.ok && payload?.report ? { report: payload.report, status: "ok" } : { report: null, status: "failed" });
      } catch {
        if (!cancelled) setState({ report: null, status: "failed" });
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  if (state.status === "loading") return <p role="status" className="flex items-center justify-center py-24 text-sm text-gray-500"><Loader2 size={18} className="mr-2 animate-spin" aria-hidden="true" />Đang mở báo cáo…</p>;
  if (state.status !== "ok" || !state.report) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <StateIcon icon="lock" />
        <h1 className="mt-4 text-2xl font-extrabold text-gray-900">{state.status === "missing" ? "Liên kết không còn hiệu lực" : "Chưa mở được báo cáo"}</h1>
        <p className="mt-2 text-gray-500">{state.status === "missing" ? "Liên kết đã hết hạn hoặc đã được giáo viên thu hồi. Ba mẹ vui lòng xin giáo viên liên kết mới." : "Vui lòng thử lại sau ít phút."}</p>
      </div>
    );
  }
  const { report } = state;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-8">
      <header className="rounded-3xl bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white">
        <p className="text-sm font-semibold text-indigo-100">Báo cáo học tập · {report.className}</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold">{report.studentName}</h1>
        <p className="mt-3 flex items-baseline gap-2"><span className="font-display text-4xl font-extrabold tabular-nums">{fmt(report.average)}</span><span className="text-sm text-indigo-100">điểm trung bình (thang 10, các bài đã có điểm)</span></p>
        <p className="mt-2 text-xs text-indigo-100">Cập nhật {new Date(report.generatedAtMillis).toLocaleString("vi-VN")}{report.teacherName ? ` · Giáo viên ${report.teacherName}` : ""}</p>
      </header>

      <section aria-labelledby="r-exams" className="rounded-3xl border border-gray-200 bg-white p-5">
        <h2 id="r-exams" className="font-display text-lg font-extrabold text-gray-900">Bài thi</h2>
        {report.exams.length === 0 ? <p className="mt-3 text-sm text-gray-500">Lớp chưa có bài thi.</p> : (
          <ul className="mt-3 divide-y divide-gray-100">
            {report.exams.map((item, index) => (
              <li key={index} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0"><span className="block truncate font-semibold text-gray-900">{item.title}</span>{item.attempts > 1 && <span className="text-xs text-gray-500">Đã làm {item.attempts} lần, lấy điểm cao nhất</span>}</span>
                {item.status === "scored" ? <b className="font-display text-xl tabular-nums text-brand-700">{fmt(item.best)}</b> : <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === "pending" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-500"}`}>{STATUS[item.status]}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="r-assign" className="rounded-3xl border border-gray-200 bg-white p-5">
        <h2 id="r-assign" className="font-display text-lg font-extrabold text-gray-900">Bài tập</h2>
        {report.assignments.length === 0 ? <p className="mt-3 text-sm text-gray-500">Lớp chưa có bài tập.</p> : (
          <ul className="mt-3 divide-y divide-gray-100">
            {report.assignments.map((item, index) => (
              <li key={index} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0"><span className="block truncate font-semibold text-gray-900">{item.title}</span>{item.dueAt && <span className="text-xs text-gray-500">Hạn {new Date(item.dueAt).toLocaleDateString("vi-VN")}</span>}</span>
                {item.status === "scored" ? <b className="font-display text-xl tabular-nums text-violet-700">{fmt(item.score)}<span className="text-xs font-semibold text-gray-400"> /{fmt(item.max)}</span></b> : <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === "pending" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-500"}`}>{STATUS[item.status]}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {report.courses.length > 0 && (
        <section aria-labelledby="r-course" className="rounded-3xl border border-gray-200 bg-white p-5">
          <h2 id="r-course" className="font-display text-lg font-extrabold text-gray-900">Tiến độ khóa học</h2>
          <ul className="mt-3 space-y-4">
            {report.courses.map((item, index) => {
              const percent = item.total ? Math.round(item.done / item.total * 100) : 0;
              return (
                <li key={index}>
                  <div className="flex justify-between gap-3 text-sm"><span className="truncate font-semibold text-gray-900">{item.title}</span><span className="shrink-0 tabular-nums text-gray-500">{item.done}/{item.total} nội dung · {percent}%</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{ width: `${percent}%` }} /></div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="text-center text-xs text-gray-400">Liên kết này chỉ dành riêng cho ba mẹ, xin không chia sẻ công khai.</p>
    </main>
  );
}
