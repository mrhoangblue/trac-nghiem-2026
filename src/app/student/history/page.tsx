"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, GraduationCap, Hourglass, RotateCcw, Sparkles } from "lucide-react";
import StateIcon from "@/components/StateIcon";
import PracticeCard from "@/components/student/PracticeCard";
import ScoreLine from "@/components/student/ScoreLine";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";
import { readView, writeView } from "@/lib/viewCache";
import { personalTrend } from "@/utils/classRanking";
import { formatDateTime } from "@/utils/examTypes";
import type { PartKey, PartRate } from "@/utils/partRates";

interface Submission {
  id: string;
  examId: string;
  examTitle: string;
  submittedAt: string | null;
  scores: { total: number; p1: number | null; p2: number | null; p3: number | null; p4?: number | null };
  /** "pending": phần tự luận chưa chấm, chưa công bố điểm. */
  gradingStatus?: "pending" | "graded" | null;
  /** Đề bật AI chấm ngay và bài đang trong hàng chờ. */
  aiGrading?: boolean;
  isTeacherPreview?: boolean;
  /** Số câu đúng từng phần; rỗng khi đề chưa công bố đáp án. */
  rates?: PartRate[];
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const PARTS = [["p1", "Phần I"], ["p2", "Phần II"], ["p3", "Phần III"], ["p4", "Phần IV"]] as const;
type Filter = "all" | "pending" | "scored";

const PART_NAMES: Record<PartKey, [string, string]> = { p1: ["Trắc nghiệm", "câu"], p2: ["Đúng/Sai", "ý"], p3: ["Trả lời ngắn", "câu"] };
const monthOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("vi-VN", { month: "long", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa rõ ngày").replace(/^tháng/, "Tháng");

/** Phần nào em đang chắc, phần nào cần luyện thêm: cộng các bài gần đây đã có đáp án. */
function PartBars({ items }: { items: Submission[] }) {
  const sum = new Map<PartKey, { right: number; total: number }>();
  for (const rate of items.flatMap((item) => item.rates ?? [])) {
    const old = sum.get(rate.key) ?? { right: 0, total: 0 };
    sum.set(rate.key, { right: old.right + rate.right, total: old.total + rate.total });
  }
  const rows = [...sum].map(([key, value]) => ({ key, ...value, percent: Math.round((value.right / value.total) * 100) }));
  if (rows.length < 2) return null;
  const weakest = rows.reduce((low, row) => (row.percent < low.percent ? row : low));
  const uneven = rows.some((row) => row.percent - weakest.percent >= 10);
  return (
    <section aria-labelledby="tung-phan" className="rounded-3xl border border-gray-200 bg-white p-4 sm:p-5">
      <h2 id="tung-phan" className="text-sm font-semibold text-gray-900">Tỉ lệ đúng từng dạng câu</h2>
      <ul className="mt-3 space-y-3.5">
        {rows.map((row) => (
          <li key={row.key}>
            <p className="flex items-baseline justify-between gap-3 text-[15px]"><span className="font-semibold text-gray-900">{PART_NAMES[row.key][0]}</span><span className="text-sm tabular-nums text-gray-600">{row.right}/{row.total} {PART_NAMES[row.key][1]} · <b className="text-gray-900">{row.percent}%</b></span></p>
            <span aria-hidden="true" className="mt-1.5 block h-2.5 overflow-hidden rounded-full bg-gray-200"><span className={`block h-full rounded-full ${uneven && row.key === weakest.key ? "bg-amber-400" : "bg-brand-600"}`} style={{ width: `${row.percent}%` }} /></span>
          </li>
        ))}
      </ul>
      {uneven && <p className="mt-4 text-sm leading-6 text-gray-700">Em nên luyện thêm dạng <b>{PART_NAMES[weakest.key][0]}</b>.</p>}
    </section>
  );
}

function Skeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Đang tải kết quả…</span>
      {[0, 1, 2, 3].map((item) => <div key={item} aria-hidden="true" className="h-24 rounded-3xl bg-white motion-safe:animate-pulse" />)}
    </div>
  );
}

export default function StudentHistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const [submissions, setSubmissions] = useState<Submission[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    if (!user) return;
    setFailed(false);
    try {
      const response = await fetch("/api/submissions/history", { cache: "no-store", headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!response.ok) throw new Error("HISTORY_LOAD_FAILED");
      const payload = await response.json() as { submissions: Submission[] };
      setSubmissions(payload.submissions);
      writeView(user.uid, "history", payload.submissions);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    queueMicrotask(() => {
      const cached = readView<Submission[]>(user.uid, "history");
      if (cached) setSubmissions(cached);
      void load();
    });
  }, [user, load]);

  const items = useMemo(() => submissions ?? [], [submissions]);
  const pendingCount = items.filter((item) => item.gradingStatus === "pending").length;
  const visible = items.filter((item) => filter === "all" || (filter === "pending") === (item.gradingStatus === "pending"));
  // Lần làm trước của cùng đề, để em thấy mình lên hay xuống. Danh sách đã xếp mới nhất trước.
  const previous = useMemo(() => {
    const result = new Map<string, number>();
    const newer = new Map<string, string>();
    for (const item of items) {
      if (item.gradingStatus === "pending" || item.isTeacherPreview) continue;
      const later = newer.get(item.examId);
      if (later) result.set(later, item.scores.total);
      newer.set(item.examId, item.id);
    }
    return result;
  }, [items]);

  const scored = items.filter((item) => item.gradingStatus !== "pending" && !item.isTeacherPreview);
  const recent = scored.slice(0, 10).reverse().map((item) => item.scores.total);
  // Bài gần nhất so với mức trung bình các bài trước, cùng cách tính với "Tiến bộ của em" trong lớp.
  const trend = personalTrend(recent.map((score) => ({ score })));

  if (!authLoading && !user) {
    return <SignInNotice>Đăng nhập để xem kết quả các bài em đã làm.</SignInNotice>;
  }

  return (
    <div className="workspace-page mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:py-10">
      <header>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">Kết quả của em</h1>
        {submissions && items.length > 0 && <p className="mt-1 text-base text-gray-600">{items.length} bài đã nộp{pendingCount ? `, ${pendingCount} bài đang chờ chấm` : ""}. Bấm vào bài để xem lời giải.</p>}
      </header>

      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4">
          <p className="text-sm font-semibold text-danger-700">{submissions ? "Chưa cập nhật được, đang hiện kết quả lần mở trước." : "Chưa tải được kết quả. Kiểm tra mạng rồi thử lại."}</p>
          <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-danger-200 bg-white px-4 text-sm font-semibold text-danger-700"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
        </div>
      )}

      {!submissions ? (!failed && <Skeleton />) : items.length === 0 ? (
        <div className="rounded-3xl border border-gray-200 bg-white px-6 py-14 text-center shadow-[var(--shadow-soft)]">
          <StateIcon icon="inbox" className="mb-4" />
          <h2 className="text-xl font-bold text-gray-900">Em chưa nộp bài nào</h2>
          <p className="mb-6 mt-2 text-gray-600">Làm thử một đề, điểm và lời giải sẽ nằm ở đây.</p>
          <Link href="/" className="edu-btn inline-flex min-h-12 items-center rounded-xl px-6 text-sm font-semibold text-white">Chọn bài để làm</Link>
        </div>
      ) : (
        <div className={`grid items-start gap-5 ${scored.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_23rem]" : ""}`}>
          {scored.length > 0 && (
            <div className="space-y-4 lg:sticky lg:top-20 lg:order-2">
          {trend && (
            <p className={`rounded-2xl border px-4 py-3 text-base leading-7 ${trend.change > 0 ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-indigo-200 bg-indigo-50 text-indigo-950"}`}>
              {trend.change > 0 ? <>Bài gần nhất cao hơn mức trung bình các bài trước <b>{fmt(trend.change)} điểm</b>.</>
                : trend.change === 0 ? "Bài gần nhất bằng mức trung bình các bài trước."
                : <>Bài gần nhất được <b>{fmt(trend.latest)}</b>, trung bình các bài trước là <b>{fmt(trend.previousAverage)}</b>. Mở bài ra xem câu sai rồi thử lại nhé.</>}
            </p>
          )}
          {recent.length >= 3 && <ScoreLine scores={recent} label={`Điểm ${recent.length} bài gần đây`} />}
              <PracticeCard ready={null} />
              <PartBars items={scored.slice(0, 10)} />
            </div>
          )}
          <div className="min-w-0 space-y-4">
          {pendingCount > 0 && pendingCount < items.length && (
            <div role="group" aria-label="Lọc kết quả" className="inline-flex rounded-2xl border border-gray-200 bg-white p-1">
              {([["all", "Tất cả"], ["pending", "Chờ chấm"], ["scored", "Có điểm"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition ${filter === value ? "bg-indigo-600 text-white" : "text-gray-700 hover:bg-gray-100"}`}>{label}</button>
              ))}
            </div>
          )}
          <ul className="space-y-3">
            {visible.map((item, index) => {
              const month = monthOf(item.submittedAt);
              const newMonth = index === 0 || month !== monthOf(visible[index - 1].submittedAt);
              const pending = item.gradingStatus === "pending";
              const before = previous.get(item.id);
              const change = before === undefined ? 0 : Math.round((item.scores.total - before) * 100) / 100;
              const parts = PARTS.filter(([key]) => typeof item.scores[key] === "number");
              return (
                <Fragment key={item.id}>
                {newMonth && <li className="px-1 pt-2 text-sm font-bold text-gray-700 first:pt-0">{month}</li>}
                <li>
                  {/* Bài chờ chấm: trang xem lại tự đưa về màn nộp ảnh nếu giáo viên mở lại tự luận. */}
                  <Link href={`/student/review/${item.id}`} className="flex items-center gap-4 rounded-3xl border border-gray-200 bg-white p-4 shadow-[var(--shadow-soft)] transition hover:border-indigo-200 hover:shadow-[var(--shadow-lift)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 sm:p-5">
                    <span className={`grid h-14 w-16 shrink-0 place-items-center rounded-2xl ${pending ? "bg-violet-50 text-violet-700" : "bg-indigo-50 text-indigo-800"}`}>
                      {pending ? (item.aiGrading ? <Sparkles size={22} aria-hidden="true" /> : <Hourglass size={22} aria-hidden="true" />) : <span className="font-display text-xl font-extrabold tabular-nums"><span className="sr-only">Điểm </span>{fmt(item.scores.total)}</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[15px] font-bold leading-5 text-gray-900">{item.examTitle}</span>
                      <span className="mt-1 block text-xs text-gray-600">{formatDateTime(item.submittedAt)}</span>
                      {pending ? (
                        <span className="mt-1 block text-xs font-semibold text-violet-700">{item.aiGrading ? "AI đang chấm tự luận" : "Chờ giáo viên chấm tự luận"}</span>
                      ) : parts.length > 1 && (
                        <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-600">{parts.map(([key, label]) => <span key={key}>{label}: <b className="tabular-nums text-gray-900">{fmt(item.scores[key] as number)}</b></span>)}</span>
                      )}
                      {change !== 0 && <span className={`mt-1 block text-xs font-semibold ${change > 0 ? "text-emerald-700" : "text-gray-600"}`}>{change > 0 ? `Tăng ${fmt(change)} điểm so với lần trước` : `Lần trước được ${fmt(before!)} điểm`}</span>}
                      {item.isTeacherPreview && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"><GraduationCap size={12} aria-hidden="true" />Bài làm thử của giáo viên</span>}
                    </span>
                    <ChevronRight size={20} className="shrink-0 text-gray-400" aria-hidden="true" />
                  </Link>
                </li>
                </Fragment>
              );
            })}
          </ul>
          </div>
        </div>
      )}
    </div>
  );
}
