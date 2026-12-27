"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import "katex/dist/katex.min.css";
import { BookOpenCheck, Check, ChevronDown, CircleDashed, FileText, History, Home, ListChecks, Minus, RotateCcw, X } from "lucide-react";
import { ParsedQuestion } from "@/utils/latexParser";
import { processLatexText } from "@/utils/textProcessor";
import ExplanationRenderer from "@/components/ExplanationRenderer";
import TikzRenderer from "@/components/TikzRenderer";
import Sheet from "@/components/Sheet";
import MathCover from "@/components/MathCover";
import { COVER_TONES, coverOf } from "@/utils/mathCover";
import { ScoreResult, formatP2Answers } from "@/utils/examTypes";
import { questionStatus, reviewAdvice, type QuestionStatus } from "@/utils/reviewStatus";
import NetXemLai from "@/components/toPhieu/NetXemLai";
import type { GoiNhap } from "@/lib/toPhieu/mucNhap";
import { SECTION_META } from "@/components/QuizClient";

interface ReviewModeProps {
  title: string;
  questions: ParsedQuestion[];
  p1Ans: Record<number, number>;
  p2Ans: Record<number, (boolean | null)[]>;
  p3Ans: Record<number, string>;
  scoreResult: ScoreResult;
  /** Điểm tối đa của đề (xem examMaxScore); mặc định thang 10. */
  maxScore?: number;
  /** Nếu true, ẩn nút "Về trang chủ" (dùng trong trang review độc lập) */
  standalone?: boolean;
  /** Đề có tự luận đã chấm: điểm, nhận xét từng câu và bài làm có nét chấm. */
  essay?: EssayReview;
  /** Còn lượt làm: hiện nút "Làm lại đề" ngay dưới điểm. */
  retakeHref?: string | null;
  /** Nét khoanh, nháp trên đề của lượt làm "Như thi giấy" (giữ 30 ngày). */
  ink?: GoiNhap | null;
}

export interface EssayReview {
  scores: Record<string, number>;
  maxPoints: Map<number, number>;
  comments: Record<string, string>;
  total: number;
  /** false: giáo viên chưa chấm xong, câu tự luận hiện "chờ chấm" thay vì tính sai. */
  graded?: boolean;
  /** Điểm và nhận xét do AI chấm, giáo viên chưa sửa. */
  byAi?: boolean;
  /** Bài làm của học sinh kèm nét chấm, hiện sau danh sách câu. */
  slot?: React.ReactNode;
}

type Filter = "all" | "wrong" | "blank" | "right";

const formatPoints = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",");

const STATUS_STYLE: Record<QuestionStatus, { border: string; bar: string; chip: string; map: string; label: string }> = {
  right: { border: "border-emerald-200", bar: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200", map: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100", label: "đúng" },
  partial: { border: "border-amber-200", bar: "bg-amber-500", chip: "bg-amber-50 text-amber-800 ring-1 ring-amber-200", map: "bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100", label: "đúng một phần" },
  wrong: { border: "border-rose-200", bar: "bg-rose-500", chip: "bg-rose-50 text-rose-700 ring-1 ring-rose-200", map: "bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100", label: "sai" },
  blank: { border: "border-gray-200", bar: "bg-gray-300", chip: "bg-gray-100 text-gray-700 ring-1 ring-gray-300", map: "border border-dashed border-gray-400 bg-white text-gray-700 hover:bg-gray-50", label: "bỏ trống" },
  pending: { border: "border-gray-200", bar: "bg-gray-300", chip: "bg-gray-100 text-gray-600 ring-1 ring-gray-200", map: "bg-gray-100 text-gray-600 ring-1 ring-gray-200 hover:bg-gray-200", label: "chờ chấm" },
};

// ── Score tiers ───────────────────────────────────────────────────────────────

function tierFor(total: number) {
  if (total >= 8) return { label: "Xuất sắc!", message: "Em đã nắm rất chắc kiến thức. Giữ vững phong độ nhé!" };
  if (total >= 6.5) return { label: "Làm tốt lắm!", message: "Kết quả khá tốt. Xem lại vài câu sai để bứt phá lên điểm cao hơn." };
  if (total >= 5) return { label: "Đã đạt yêu cầu", message: "Em đang đi đúng hướng. Đọc kỹ lời giải các câu sai để củng cố thêm." };
  return { label: "Mình ôn thêm nhé", message: "Xem lời giải các câu sai rồi làm lại, lần sau em sẽ khá hơn." };
}

// ── Animated score ───────────────────────────────────────────────────────

function useCountUp(target: number, durationMs = 1200) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      queueMicrotask(() => setValue(target));
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / durationMs));
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);
  return value;
}

/** Điểm chạy dọc đồ thị của đề: chấm vàng dừng ở đúng tỉ lệ điểm đạt được. */
function ScoreHero({ seed, total, max, celebrate, children }: { seed: string; total: number; max: number; celebrate: boolean; children: React.ReactNode }) {
  const shown = useCountUp(total);
  return (
    <section aria-label="Kết quả bài làm" className="result-pop relative overflow-hidden rounded-3xl text-white shadow-[var(--shadow-soft)] sm:grid sm:grid-cols-[1fr_minmax(0,38%)]" style={{ backgroundColor: COVER_TONES[coverOf(seed).tone].bg }}>
      <div className="relative h-24 overflow-hidden sm:order-2 sm:h-auto"><MathCover seed={seed} progress={max > 0 ? shown / max : 0} /></div>
      <div className="p-5 pt-3 sm:p-8">
        <p className="flex items-baseline gap-2 font-display font-extrabold tabular-nums"><span className="text-6xl leading-none sm:text-7xl sm:leading-none">{formatPoints(shown)}</span><span className="text-lg text-white/85">/ {formatPoints(max)} điểm</span></p>
        {children}
      </div>
      {celebrate && <Confetti />}
    </section>
  );
}

function Confetti() {
  const colors = ["#FDE68A", "#A5B4FC", "#F9A8D4", "#6EE7B7", "#FFFFFF", "#93C5FD"];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          className="result-confetti absolute top-0 block h-3 w-1.5 rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], animationDelay: `${(i % 7) * 0.18}s`, animationDuration: `${2.4 + (i % 5) * 0.35}s` }}
        />
      ))}
    </div>
  );
}

export default function ReviewMode({
  title,
  questions,
  p1Ans,
  p2Ans,
  p3Ans,
  scoreResult,
  maxScore = 10,
  standalone = false,
  essay,
  retakeHref = null,
  ink = null,
}: ReviewModeProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const mapRef = useRef<HTMLElement>(null);
  /** Câu đang bị bộ lọc ẩn thì bỏ lọc trước rồi mới cuộn tới. */
  const goTo = (index: number) => {
    if (!document.getElementById(`review-q-${index + 1}`)) setFilter("all");
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`review-q-${index + 1}`)?.scrollIntoView({ block: "start" })));
  };
  /** Đã kéo qua bản đồ câu: hiện nút nổi mở danh sách câu (màn rộng thì bản đồ dính trên đầu). */
  const [mapPassed, setMapPassed] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Vùng xét kéo dài xuống dưới: chỉ báo khi bản đồ đã khuất phía trên, kể cả lúc nhảy thẳng tới một câu.
    const observer = new IntersectionObserver(([entry]) => setMapPassed(!entry.isIntersecting), { rootMargin: "0px 0px 100000px 0px" });
    observer.observe(map);
    return () => observer.disconnect();
  }, []);
  const showWrong = () => { setFilter("wrong"); requestAnimationFrame(() => mapRef.current?.scrollIntoView({ block: "start" })); };
  /** Bài làm tự luận chỉ hiện khi không lọc câu. */
  const showEssayWork = () => { setFilter("all"); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("bai-lam-tu-luan")?.scrollIntoView({ block: "start" }))); };
  const tier = tierFor((scoreResult.total / maxScore) * 10);
  const statuses = questions.map((q) => questionStatus(q, p1Ans, p2Ans, p3Ans, essay));
  const rightCount = statuses.filter((status) => status === "right").length;
  const pendingCount = statuses.filter((status) => status === "pending").length;
  // Câu tự luận được một phần điểm không gọi là "sai", nhưng vẫn nằm chung mục cần xem lại.
  const partialCount = statuses.filter((status) => status === "partial").length;
  const blankCount = statuses.filter((status) => status === "blank").length;
  const reviewCount = statuses.length - rightCount - pendingCount - blankCount;
  const results = statuses.map((status) => status === "right");
  const essayRows = essay
    ? questions.flatMap((q, idx) => (q.type === "essay" ? [{ number: idx + 1, id: q.id, max: essay.maxPoints.get(q.id) ?? 0, got: essay.scores[q.id] }] : []))
    : [];

  const p2Max = scoreResult.part2?.details?.length ?? 0;
  const sections = [
    { key: "multiple_choice", label: "Phần I · Trắc nghiệm", score: scoreResult.p1, ratio: scoreResult.part1?.total ? scoreResult.part1.correct / scoreResult.part1.total : null, detail: scoreResult.part1 ? `${scoreResult.part1.correct}/${scoreResult.part1.total} câu đúng` : "", bar: "bg-blue-700" },
    { key: "true_false", label: "Phần II · Đúng/Sai", score: scoreResult.p2, ratio: p2Max ? scoreResult.part2.details.reduce((sum, d) => sum + (d.maxMatch ? d.match / d.maxMatch : 0), 0) / p2Max : null, detail: scoreResult.part2?.details?.map((d) => formatP2Answers(d.match, d.maxMatch)).join(" · ") ?? "", bar: "bg-orange-700" },
    { key: "short_answer", label: "Phần III · Trả lời ngắn", score: scoreResult.p3, ratio: scoreResult.part3?.total ? scoreResult.part3.correct / scoreResult.part3.total : null, detail: scoreResult.part3 ? `${scoreResult.part3.correct}/${scoreResult.part3.total} câu đúng` : "", bar: "bg-teal-700" },
    ...(essay ? [{ key: "essay", label: "Phần IV · Tự luận", score: essay.graded === false ? 0 : scoreResult.p4 ?? 0, ratio: essay.graded !== false && essay.total > 0 ? (scoreResult.p4 ?? 0) / essay.total : null, detail: essay.graded === false ? "Chưa chấm xong" : "", bar: "bg-violet-700" }] : []),
  ].filter((s) => questions.some((q) => q.type === s.key));
  const advice = reviewAdvice(sections, blankCount, questions.length);

  const numbers = questions.map((q, idx) => (
    <a key={q.id} href={`#review-q-${idx + 1}`} onClick={(event) => { event.preventDefault(); setListOpen(false); goTo(idx); }} aria-label={`Câu ${idx + 1}: ${STATUS_STYLE[statuses[idx]].label}`} title={`Câu ${idx + 1}: ${STATUS_STYLE[statuses[idx]].label}`} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold transition ${STATUS_STYLE[statuses[idx]].map}`}>
      {idx + 1}
    </a>
  ));

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:py-10">
      {/* ── Score hero ─────────────────────────────────────────────────────── */}
      <ScoreHero seed={title} total={scoreResult.total} max={maxScore} celebrate={!standalone && scoreResult.total / maxScore >= 0.8}>
        <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{tier.label}</h1>
        <p className="mt-1 line-clamp-2 text-sm font-semibold text-white/85">{title}</p>
        {/* Không có câu sai thì lời nhắc "xem câu sai" không đúng; phần gợi ý bên dưới đã nói về câu bỏ trống. */}
        {(reviewCount > 0 || rightCount === questions.length) && <p className="mt-2 max-w-md text-[15px] leading-6 text-white/90">{tier.message}</p>}
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[15px] font-semibold">
          <span className="inline-flex items-center gap-1.5"><Check size={16} aria-hidden="true" />{rightCount} câu đúng</span>
          <span className="inline-flex items-center gap-1.5"><X size={16} aria-hidden="true" />{reviewCount - partialCount} câu sai</span>
          {partialCount > 0 && <span className="inline-flex items-center gap-1.5"><CircleDashed size={16} aria-hidden="true" />{partialCount} câu đúng một phần</span>}
          {blankCount > 0 && <span className="inline-flex items-center gap-1.5"><Minus size={16} aria-hidden="true" />{blankCount} câu bỏ trống</span>}
          {pendingCount > 0 && <span className="inline-flex items-center gap-1.5"><Minus size={16} aria-hidden="true" />{pendingCount} câu tự luận chờ chấm</span>}
        </p>
        {(reviewCount > 0 || retakeHref || essay?.slot) && (
          <div className="mt-5 flex flex-wrap gap-2.5">
            {reviewCount > 0 && <button type="button" onClick={showWrong} className="inline-flex min-h-12 items-center rounded-xl bg-white px-5 text-sm font-bold text-gray-900 hover:bg-gray-100">{partialCount ? `Xem ${reviewCount} câu chưa trọn điểm` : `Xem ${reviewCount} câu sai`}</button>}
            {essay?.slot && <button type="button" onClick={showEssayWork} className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-white/70 px-5 text-sm font-bold text-white hover:bg-white/15"><FileText size={17} aria-hidden="true" />Bài làm tự luận</button>}
            {/* Tải hẳn trang: vừa nộp xong thì địa chỉ không đổi, chuyển trang kiểu Link sẽ đứng yên. */}
            {retakeHref && <a href={retakeHref} className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-white/70 px-5 text-sm font-bold text-white hover:bg-white/15"><RotateCcw size={17} aria-hidden="true" />Làm lại đề</a>}
          </div>
        )}
      </ScoreHero>

      {(advice.good || advice.next) && (
        <section aria-label="Gợi ý cho em" className="mt-6 rounded-3xl border border-indigo-200 bg-indigo-50 px-5 py-4 text-base leading-7 text-indigo-950">
          {advice.good && <p>Em làm tốt nhất ở <b>{advice.good}</b>.</p>}
          {advice.next?.kind === "blank" && <p>Em bỏ trống <b>{advice.next.count} câu</b>. Lần sau thử trả lời hết, câu chưa chắc vẫn nên chọn một đáp án.</p>}
          {advice.next?.kind === "section" && <p>Nên ôn trước: <b>{advice.next.label}</b>. Mở lời giải các câu chưa trọn điểm của phần này bên dưới.</p>}
        </section>
      )}

      {/* ── Section breakdown ─────────────────────────────────────────────── */}
      <section className={`mt-6 overflow-hidden rounded-3xl border border-gray-200 bg-white max-sm:divide-y max-sm:divide-gray-100 sm:grid sm:gap-4 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent ${sections.length === 3 ? "sm:grid-cols-3" : sections.length === 2 ? "sm:grid-cols-2" : ""}`} aria-label="Điểm từng phần">
        {sections.map((s, i) => (
          <div key={s.key} className="result-rise px-5 py-4 sm:rounded-3xl sm:border sm:border-gray-200 sm:bg-white sm:p-5 sm:shadow-[var(--shadow-soft)]" style={{ animationDelay: `${150 + i * 90}ms` }}>
            <div className="flex items-baseline justify-between gap-3 sm:block">
            <p className="text-sm font-semibold text-gray-600">{s.label}</p>
            <p className="shrink-0 font-display text-xl font-extrabold text-gray-900 sm:mt-1 sm:text-3xl">{formatPoints(s.score)}<span className="ml-1 text-base font-semibold text-gray-500">{s.key === "essay" && essay ? `/ ${formatPoints(essay.total)} điểm` : "điểm"}</span></p>
            </div>
            {s.ratio !== null && (
              <div className="mt-2 h-2 overflow-hidden sm:mt-3 rounded-full bg-gray-100">
                <div className={`h-full rounded-full ${s.bar}`} style={{ width: `${Math.round(Math.min(1, s.ratio) * 100)}%` }} />
              </div>
            )}
            {s.detail && <p className="mt-1.5 text-[13px] leading-5 text-gray-600 sm:mt-2">{s.detail}</p>}
            {s.key === "essay" && essayRows.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-xs text-gray-600" aria-label="Điểm từng câu tự luận">
                {essayRows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3">
                    <a href={`#review-q-${row.number}`} className="inline-flex min-h-11 min-w-11 items-center font-semibold text-violet-700 hover:underline">Câu {row.number}</a>
                    <span className="tabular-nums">{essay?.graded === false || row.got === undefined ? "chưa chấm" : formatPoints(row.got)} / {formatPoints(row.max)} điểm</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </section>

      {/* ── Question map + filter ─────────────────────────────────────────── */}
      <section ref={mapRef} className="result-rise z-20 mt-6 scroll-mt-20 lg:sticky lg:top-[4.5rem] rounded-3xl border border-gray-200 bg-white/85 p-4 shadow-[var(--shadow-soft)] backdrop-blur-xl sm:p-5" style={{ animationDelay: "380ms" }} aria-label="Bản đồ câu hỏi">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-lg font-bold text-gray-900">Xem lại từng câu</h2>
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-gray-100 p-1 sm:flex" role="tablist" aria-label="Lọc câu hỏi">
            {([["all", `Tất cả (${results.length})`], ["wrong", partialCount ? `Chưa trọn điểm (${reviewCount})` : `Làm sai (${reviewCount})`], ...(blankCount ? [["blank", `Bỏ trống (${blankCount})`]] : []), ["right", `Đúng (${rightCount})`]] as [Filter, string][]).map(([key, label]) => (
              <button key={key} role="tab" aria-selected={filter === key} onClick={() => setFilter(key)} className={`min-h-11 flex-1 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-all sm:flex-none sm:text-sm ${filter === key ? "bg-white text-brand-700 shadow-sm" : "text-gray-500 hover:text-gray-800"}`}>{label}</button>
            ))}
          </div>
        </div>
        <div className="no-scrollbar mt-3 flex flex-wrap gap-1.5 lg:flex-nowrap lg:overflow-x-auto lg:py-1">
          {numbers}
        </div>
      </section>

      {/* ── Per-question review ───────────────────────────────────────────── */}
      <div className="mt-6 space-y-5">
        {questions.map((q, idx) => {
          const status = statuses[idx];
          const isCorrect = status === "right";
          if ((filter === "wrong" && status !== "wrong" && status !== "partial") || (filter === "blank" && status !== "blank") || (filter === "right" && !isCorrect)) return null;
          const prevType = idx > 0 ? questions[idx - 1].type : null;
          const isFirstOfSection = filter === "all" && (idx === 0 || prevType !== q.type);
          const sectionMeta = SECTION_META[q.type];
          const hasExplanation = !!(q.explanation || q.explanationTikzImageUrl || q.explanationTikzCode);

          return (
            <div key={q.id} id={`review-q-${idx + 1}`} className="scroll-mt-20 lg:scroll-mt-48">
              {isFirstOfSection && sectionMeta && (
                <div className="mb-4 mt-8 flex items-center gap-3 first:mt-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-700 font-display text-sm font-extrabold text-white">{sectionMeta.roman}</span>
                  <div>
                    <p className="text-sm font-bold text-gray-900">{sectionMeta.label}</p>
                  </div>
                </div>
              )}
              <article className={`relative overflow-hidden rounded-3xl border bg-white p-5 shadow-[var(--shadow-soft)] sm:p-6 ${STATUS_STYLE[status].border}`}>
                <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${STATUS_STYLE[status].bar}`} />
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-gray-900 px-3 py-1 text-xs font-bold text-white">Câu {idx + 1}</span>
                  {q.type === "essay" ? (
                    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[status].chip}`}>
                      {status === "pending"
                        ? `Chờ chấm · tối đa ${formatPoints(essay?.maxPoints.get(q.id) ?? 0)} điểm`
                        : `${formatPoints(essay?.scores[q.id] ?? 0)} / ${formatPoints(essay?.maxPoints.get(q.id) ?? 0)} điểm${status === "partial" ? " · đúng một phần" : status === "wrong" ? " · chưa đạt" : ""}`}
                    </span>
                  ) : (
                    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[status].chip}`}>
                      {isCorrect ? <Check size={13} aria-hidden="true" /> : status === "blank" ? <Minus size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}{isCorrect ? "Chính xác" : status === "blank" ? "Bỏ trống" : "Chưa đúng"}
                    </span>
                  )}
                </div>
                <div className="exam-reading mb-4 font-medium leading-relaxed text-gray-900">
                  {processLatexText(q.questionText)}
                </div>

                {(q.tikzImageUrl || q.tikzCode) && (
                  <div className="mb-4 flex justify-center rounded-2xl border border-gray-200 bg-gray-50 p-4">
                    {q.tikzImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={q.tikzImageUrl} alt="Hình vẽ Toán học" className="h-auto max-w-full" loading="lazy" />
                    ) : (
                      <TikzRenderer code={q.tikzCode as string} />
                    )}
                  </div>
                )}

                {/* ── P1 review ── */}
                {q.type === "multiple_choice" && q.options && (
                  <div className="mb-4 grid gap-2">
                    {q.options.map((opt, i) => {
                      const isStudentPick = p1Ans[q.id] === i;
                      const isCorrectAns = (q.correctAnswer as number) === i;
                      return (
                        <div key={i} className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-sm ${isCorrectAns ? "border-emerald-300 bg-emerald-50 text-emerald-950" : isStudentPick ? "border-rose-300 bg-rose-50 text-rose-950" : "border-gray-200 bg-white text-gray-600"}`}>
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${isCorrectAns ? "bg-emerald-500 text-white" : isStudentPick ? "bg-rose-500 text-white" : "bg-gray-100 text-gray-500"}`}>{String.fromCharCode(65 + i)}</span>
                          <span className="flex min-w-0 flex-1 flex-col gap-x-3 gap-y-1 sm:flex-row sm:items-center">
                          <span className="min-w-0 flex-1 text-[15px] leading-6">{processLatexText(opt)}</span>
                          {isCorrectAns && <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700"><Check size={14} aria-hidden="true" />Đáp án đúng</span>}
                          {isStudentPick && !isCorrectAns && <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-rose-700"><X size={14} aria-hidden="true" />Em chọn</span>}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ── P2 review ── */}
                {q.type === "true_false" && q.options && (
                  <ul className="mb-4 divide-y divide-gray-200 rounded-2xl border border-gray-200 text-sm">
                    {q.options.map((stmt, i) => {
                      const correctBool = (q.correctAnswer as boolean[])[i];
                      const studentVal = (p2Ans[q.id] ?? [])[i];
                      const answered = studentVal === true || studentVal === false;
                      const isMatch = studentVal === correctBool;
                      return (
                        <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 gap-y-2 px-3 py-3 sm:grid-cols-[1.75rem_minmax(0,1fr)_auto] sm:items-center sm:px-4">
                          <span className="font-bold text-violet-700">{String.fromCharCode(97 + i)}</span>
                          <div className="min-w-0 leading-relaxed text-gray-900">{processLatexText(stmt)}</div>
                          <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 sm:col-start-3 sm:justify-end">
                            <span className={`inline-flex items-center gap-1 font-semibold ${!answered ? "text-gray-700" : isMatch ? "text-emerald-800" : "text-rose-800"}`}>
                              {!answered ? <Minus size={15} aria-hidden="true" /> : isMatch ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
                              {answered ? `Em chọn ${studentVal ? "Đúng" : "Sai"}` : "Em bỏ trống"}
                            </span>
                            {!isMatch && <span className="text-gray-800">Đáp án: <b>{correctBool ? "Đúng" : "Sai"}</b></span>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {q.type === "essay" && String(q.correctAnswer ?? "").trim() && (
                  <p className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"><b>Đáp số:</b> {processLatexText(String(q.correctAnswer))}</p>
                )}

                {q.type === "essay" && essay?.comments[q.id] && (
                  <p className="mb-4 rounded-2xl border border-violet-200 bg-violet-50/60 px-4 py-3 text-sm text-violet-900"><b>{essay.byAi ? "Nhận xét của AI:" : "Nhận xét của giáo viên:"}</b> {processLatexText(essay.comments[q.id])}</p>
                )}

                {/* ── P3 review ── */}
                {q.type === "short_answer" && (
                  <div className="mb-4 grid gap-2 text-sm sm:grid-cols-2">
                    <div className={`rounded-2xl border px-4 py-3 ${isCorrect ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
                      <p className="text-xs font-semibold text-gray-500">Em nhập</p>
                      <p className={`mt-1 text-lg font-bold ${isCorrect ? "text-emerald-800" : "text-rose-800"}`}>{p3Ans[q.id] || <em className="text-sm font-medium text-gray-500">Chưa trả lời</em>}</p>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                      <p className="text-xs font-semibold text-gray-500">Đáp án đúng</p>
                      <p className="mt-1 text-lg font-bold text-emerald-800">
                        {q.correctAnswerImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={q.correctAnswerImageUrl} alt="Đáp án MathType" className="inline-block h-auto max-h-16 max-w-full align-middle" />
                        ) : (
                          processLatexText(String(q.correctAnswer ?? ""))
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {ink && <NetXemLai cau={q} tatCa={questions} goi={ink} dapAn={{ p1Ans, p2Ans, p3Ans }} />}

                {/* Explanation: opened by default on wrong answers */}
                {hasExplanation && (
                  <details open={!isCorrect} className="group rounded-2xl border border-indigo-100 bg-indigo-50/60">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-indigo-700 [&::-webkit-details-marker]:hidden">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-sm"><BookOpenCheck size={15} aria-hidden="true" /></span>
                      Lời giải chi tiết
                      <ChevronDown size={16} aria-hidden="true" className="ml-auto transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="border-t border-indigo-100 px-4 pb-4 pt-3">
                      {(q.explanationTikzImageUrl || q.explanationTikzCode) && (
                        <div className="mb-3 flex justify-center rounded-xl border border-gray-200 bg-white p-3">
                          {q.explanationTikzImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={q.explanationTikzImageUrl} alt="Hình vẽ lời giải" className="h-auto max-w-full" loading="lazy" />
                          ) : (
                            <TikzRenderer code={q.explanationTikzCode as string} />
                          )}
                        </div>
                      )}
                      {q.explanation && (
                        <div className="text-sm leading-relaxed text-gray-700">
                          <ExplanationRenderer explanation={q.explanation} />
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </article>
            </div>
          );
        })}
        {filter === "all" && essay?.slot}
        {filter !== "all" && filter !== "blank" && (filter === "wrong" ? reviewCount : rightCount) === 0 && (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center text-sm text-gray-500">
            {filter === "wrong" ? "Tuyệt vời — không có câu nào sai!" : "Chưa có câu nào đúng hoàn toàn. Xem lời giải để cải thiện nhé."}
          </div>
        )}
      </div>

      {mapPassed && (
        <button type="button" onClick={() => setListOpen(true)} className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-20 inline-flex min-h-12 items-center gap-2 rounded-full bg-gray-900 px-5 text-sm font-bold text-white shadow-[var(--shadow-lift)] hover:bg-gray-800 md:bottom-5 lg:hidden"><ListChecks size={18} aria-hidden="true" />Danh sách câu</button>
      )}
      <Sheet open={listOpen} onClose={() => setListOpen(false)} title="Danh sách câu">
        <div className="flex flex-wrap gap-2 p-4">{numbers}</div>
        <p className="px-4 pb-5 text-sm leading-6 text-gray-600">Xanh là đúng, vàng là đúng một phần, đỏ là sai, viền đứt là bỏ trống.</p>
      </Sheet>

      {!standalone && (
        <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-6 font-semibold text-gray-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700">
            <Home size={18} aria-hidden="true" />Về trang chủ
          </Link>
          <Link href="/student/history" className="edu-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-6 font-semibold text-white">
            <History size={18} aria-hidden="true" />Lịch sử làm bài
          </Link>
        </div>
      )}
    </div>
  );
}
