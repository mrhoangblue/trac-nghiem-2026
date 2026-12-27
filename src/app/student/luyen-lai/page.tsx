"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, Loader2, RotateCcw, X } from "lucide-react";
import ExplanationRenderer from "@/components/ExplanationRenderer";
import TikzRenderer from "@/components/TikzRenderer";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";
import type { ParsedQuestion } from "@/utils/latexParser";
import type { PracticeAnswer } from "@/utils/practice";
import { processLatexText } from "@/utils/textProcessor";

interface Item { key: string; examId: string; examTitle: string; again: boolean; blank: boolean; question: ParsedQuestion }
interface Round { set: Item[]; ready: number; waiting: number; done: number }
interface Result { correct: boolean; stage: number; seed: boolean; correctAnswer: ParsedQuestion["correctAnswer"]; correctAnswerImageUrl: string | null; explanation: string; explanationTikzImageUrl: string | null; explanationTikzCode: string | null }

const PRIMARY = "edu-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-base font-bold text-white disabled:opacity-50";
const letter = (index: number) => String.fromCharCode(65 + index);

function Figure({ url, code, alt }: { url?: string | null; code?: string | null; alt: string }) {
  if (!url && !code) return null;
  return (
    <div className="mt-4 flex justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={alt} className="h-auto max-h-80 max-w-full" /> : <TikzRenderer code={code as string} />}
    </div>
  );
}

function Options({ question, answer, result, onChange }: { question: ParsedQuestion; answer: PracticeAnswer; result: Result | null; onChange: (value: PracticeAnswer) => void }) {
  if (question.type === "multiple_choice") {
    return (
      <div role="radiogroup" aria-label="Phương án" className="grid gap-2.5 sm:grid-cols-2">
        {(question.options ?? []).map((option, index) => {
          const chosen = answer === index;
          const right = result?.correctAnswer === index;
          const look = right ? "border-emerald-500 bg-emerald-50" : result && chosen ? "border-rose-400 bg-rose-50" : chosen ? "border-brand-500 bg-brand-50" : "border-gray-200 bg-white";
          return (
            <button key={index} type="button" role="radio" aria-checked={chosen} disabled={Boolean(result)} onClick={() => onChange(index)} className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition-colors ${look} ${result ? "" : "hover:border-brand-300"}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-sm font-bold ${right ? "bg-emerald-700 text-white" : result && chosen ? "bg-rose-700 text-white" : chosen ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-700"}`}>{right ? <Check size={17} aria-label="Đáp án đúng" /> : result && chosen ? <X size={17} aria-label="Em chọn, chưa đúng" /> : letter(index)}</span>
              <span className="min-w-0 flex-1 overflow-x-auto py-1 leading-relaxed text-gray-900">{processLatexText(option)}</span>
            </button>
          );
        })}
      </div>
    );
  }
  if (question.type === "true_false") {
    const row = Array.isArray(answer) ? answer : [];
    const key = Array.isArray(result?.correctAnswer) ? result.correctAnswer : null;
    return (
      <ul className="grid gap-2.5">
        {(question.options ?? []).map((option, index) => {
          const right = key ? key[index] === row[index] : null;
          return (
            <li key={index} className={`rounded-2xl border-2 p-3 sm:flex sm:items-center sm:gap-4 ${right === null ? "border-gray-200 bg-white" : right ? "border-emerald-300 bg-emerald-50" : "border-rose-300 bg-rose-50"}`}>
              <div className="flex min-w-0 flex-1 gap-2.5 leading-relaxed text-gray-900"><b className="text-brand-700">{String.fromCharCode(97 + index)})</b><span className="min-w-0 flex-1 overflow-x-auto">{processLatexText(option)}</span></div>
              {key ? <p className={`mt-2 shrink-0 text-sm font-semibold sm:mt-0 ${right ? "text-emerald-800" : "text-rose-800"}`}>{right ? "Em đúng" : `Ý này ${key[index] ? "Đúng" : "Sai"}`}</p> : (
                <div role="radiogroup" aria-label={`Ý ${String.fromCharCode(97 + index)}`} className="mt-3 grid shrink-0 grid-cols-2 gap-2 sm:mt-0 sm:w-44">
                  {[true, false].map((value) => (
                    <button key={String(value)} type="button" role="radio" aria-checked={row[index] === value} onClick={() => onChange((question.options ?? []).map((_, at) => (at === index ? value : row[at] ?? null)))} className={`min-h-11 rounded-xl border-2 text-sm font-bold transition-colors ${row[index] === value ? "border-brand-600 bg-brand-600 text-white" : "border-gray-200 bg-white text-gray-800 hover:border-brand-300"}`}>{value ? "Đúng" : "Sai"}</button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <div>
      <label htmlFor="dap-so" className="text-sm font-semibold text-gray-800">Đáp số của em</label>
      <input id="dap-so" value={typeof answer === "string" ? answer : ""} disabled={Boolean(result)} onChange={(event) => onChange(event.target.value)} autoComplete="off" maxLength={20} aria-describedby="dap-so-goi-y"
        className={`mt-1.5 block h-14 w-full max-w-xs scroll-mb-52 md:scroll-mb-32 rounded-2xl border-2 bg-white px-4 text-xl font-bold text-gray-900 ${result ? (result.correct ? "border-emerald-500" : "border-rose-400") : "border-gray-300 focus:border-brand-500"}`} />
      <p id="dap-so-goi-y" className="mt-1.5 text-sm text-gray-600">Số thập phân viết dấu phẩy, ví dụ −2,5.</p>
      {result && !result.correct && (
        <p className="mt-3 text-base text-gray-900">Đáp án đúng: {/* eslint-disable-next-line @next/next/no-img-element */}
          {result.correctAnswerImageUrl ? <img src={result.correctAnswerImageUrl} alt="Đáp án" className="inline-block max-h-14 max-w-full" /> : <b>{processLatexText(String(result.correctAnswer ?? ""))}</b>}</p>
      )}
    </div>
  );
}

const ready = (question: ParsedQuestion, answer: PracticeAnswer) =>
  question.type === "true_false" ? Array.isArray(answer) && answer.length === (question.options?.length ?? 0) && answer.every((value) => value !== null)
    : typeof answer === "number" || (typeof answer === "string" && answer.trim() !== "");

export default function PracticePage() {
  const { user, loading } = useAuth();
  const [round, setRound] = useState<Round | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<PracticeAnswer>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [marks, setMarks] = useState<boolean[]>([]);
  const [seeds, setSeeds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const verdict = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setFailed(false); setRound(null); setIndex(0); setAnswer(null); setResult(null); setMarks([]); setSeeds(0); setError("");
    try {
      const response = await fetch("/api/student/practice", { cache: "no-store", headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!response.ok) throw new Error("PRACTICE_LOAD_FAILED");
      setRound(await response.json() as Round);
    } catch { setFailed(true); }
  }, [user]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);

  if (!loading && !user) return <SignInNotice>Đăng nhập để luyện lại các câu em từng làm sai.</SignInNotice>;

  const item = round?.set[index];
  const next = () => { setIndex((value) => value + 1); setAnswer(null); setResult(null); setError(""); top.current?.scrollIntoView({ block: "start" }); };

  const check = async () => {
    if (!user || !item || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/student/practice", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ examId: item.examId, questionId: item.question.id, answer }) });
      if (response.status === 409 || response.status === 404) { next(); setError("Câu vừa rồi em đã luyện ở máy khác, mình sang câu này nhé."); return; }
      if (!response.ok) throw new Error("PRACTICE_SAVE_FAILED");
      const payload = await response.json() as Result;
      setResult(payload);
      setMarks((value) => [...value, payload.correct]);
      if (payload.seed) setSeeds((value) => value + 1);
      setTimeout(() => verdict.current?.scrollIntoView({ block: "nearest" }), 50);
    } catch { setError("Chưa gửi được câu trả lời. Kiểm tra mạng rồi bấm lại."); } finally { setBusy(false); }
  };

  const rightCount = marks.filter(Boolean).length;
  return (
    <div ref={top} className="workspace-page mx-auto w-full max-w-3xl scroll-mt-20 px-4 py-6 sm:py-10">
      <header className="flex items-end justify-between gap-4">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">Luyện câu sai</h1>
        {item && <p className="shrink-0 text-sm font-semibold tabular-nums text-gray-700">Câu {index + 1}/{round?.set.length}</p>}
      </header>
      {item && (
        <div aria-hidden="true" className="mt-4 flex gap-1.5">
          {round?.set.map((entry, at) => <span key={entry.key} className={`h-2 flex-1 rounded-full ${marks[at] === true ? "bg-emerald-500" : marks[at] === false ? "bg-amber-400" : at === index ? "bg-brand-300" : "bg-gray-200"}`} />)}
        </div>
      )}

      {failed ? (
        <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4">
          <p className="text-sm font-semibold text-danger-700">Chưa tải được câu luyện. Kiểm tra mạng rồi thử lại.</p>
          <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-danger-200 bg-white px-4 text-sm font-semibold text-danger-700"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
        </div>
      ) : !round ? (
        <div role="status" className="mt-6 h-80 rounded-3xl bg-white motion-safe:animate-pulse"><span className="sr-only">Đang chọn câu cho em…</span></div>
      ) : item ? (
        <>
          <article key={item.key} className="exam-reading mt-5 rounded-3xl border border-gray-200 bg-white p-4 sm:p-7">
            <p className="font-sans text-sm text-gray-600">{item.examTitle}{item.again ? " · hỏi lại sau hai ngày" : item.blank ? " · lần trước em bỏ trống" : ""}</p>
            <div className="mt-3 leading-relaxed text-gray-900">{processLatexText(item.question.questionText)}</div>
            <Figure url={item.question.tikzImageUrl} code={item.question.tikzCode} alt="Hình vẽ của câu hỏi" />
            {item.question.imageUrls?.map((url) => <Figure key={url} url={url} alt="Hình minh họa của câu hỏi" />)}
            <div className="mt-5"><Options question={item.question} answer={answer} result={result} onChange={setAnswer} /></div>
          </article>

          {error && <p role="alert" className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">{error}</p>}

          {result ? (
            <div ref={verdict} role="status" className={`mt-4 scroll-mb-40 rounded-3xl border p-4 sm:p-6 ${result.correct ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
              <p className={`flex items-center gap-2 font-display text-xl font-extrabold ${result.correct ? "text-emerald-900" : "text-amber-950"}`}>{result.correct && <CheckCircle2 size={24} aria-hidden="true" />}{result.correct ? (result.stage === 2 ? "Đúng lần thứ hai, em nắm chắc rồi" : "Đúng rồi") : "Chưa đúng"}</p>
              <p className="mt-1 text-[15px] text-gray-800">{result.seed ? "Em vừa kiếm được 1 hạt cho cú." : result.correct ? (result.stage === 2 ? "Câu này sẽ không hỏi lại nữa." : "Hai ngày nữa câu này quay lại để em nhớ lâu.") : "Xem lời giải bên dưới, ngày mai câu này quay lại."}</p>
              {(result.explanation || result.explanationTikzImageUrl || result.explanationTikzCode) && (
                <details open={!result.correct} className="mt-4 rounded-2xl bg-white">
                  <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-bold text-brand-800">Lời giải</summary>
                  <div className="exam-reading px-4 pb-4 leading-relaxed text-gray-900">
                    {result.explanation && <ExplanationRenderer explanation={result.explanation} />}
                    <Figure url={result.explanationTikzImageUrl} code={result.explanationTikzCode} alt="Hình vẽ lời giải" />
                  </div>
                </details>
              )}
            </div>
          ) : null}

          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-4 flex justify-end bg-gradient-to-t from-gray-50 via-gray-50/95 to-transparent px-4 pb-4 pt-5 md:bottom-0">
            {result
              ? <button type="button" onClick={next} className={`${PRIMARY} w-full sm:w-auto`}>{index + 1 < round.set.length ? "Câu tiếp" : "Xem kết quả"}<ArrowRight size={18} aria-hidden="true" /></button>
              : <button type="button" onClick={() => void check()} disabled={busy || !ready(item.question, answer)} className={`${PRIMARY} w-full sm:w-auto`}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}Kiểm tra</button>}
          </div>
        </>
      ) : marks.length > 0 ? (
        <section className="result-pop mt-6 rounded-3xl border border-gray-200 bg-white px-5 py-10 text-center">
          <p className="font-display text-5xl font-extrabold tabular-nums text-gray-900">{rightCount}/{marks.length}</p>
          <h2 className="mt-2 text-xl font-bold text-gray-900">{rightCount === marks.length ? "Em làm đúng hết lượt này" : `Em gỡ được ${rightCount} câu`}</h2>
          <p className="mx-auto mt-2 max-w-md text-base leading-7 text-gray-700">{rightCount < marks.length ? "Câu chưa đúng sẽ quay lại vào ngày mai. " : "Hai ngày nữa mình hỏi lại một lần để em nhớ lâu. "}{seeds > 0 && `Em có thêm ${seeds} hạt cho cú.`}</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            {seeds > 0 && <Link href="/student/cu" className={PRIMARY}>Cho cú ăn</Link>}
            {round.ready > marks.length && <button type="button" onClick={() => void load()} className={seeds > 0 ? "min-h-12 rounded-xl border border-gray-300 bg-white px-6 text-base font-bold text-gray-900 hover:border-brand-300" : PRIMARY}>Luyện thêm một lượt</button>}
            <Link href="/" className="inline-flex min-h-12 items-center justify-center rounded-xl px-6 text-base font-bold text-gray-800 hover:bg-gray-100">Về Hôm nay</Link>
          </div>
        </section>
      ) : (
        <section className="mt-6 rounded-3xl border border-gray-200 bg-white px-5 py-10 text-center">
          <CheckCircle2 size={40} aria-hidden="true" className="mx-auto text-emerald-600" />
          <h2 className="mt-3 text-xl font-bold text-gray-900">{round.waiting > 0 ? "Hôm nay em luyện xong rồi" : "Chưa có câu sai nào để luyện"}</h2>
          <p className="mx-auto mt-2 max-w-md text-base leading-7 text-gray-700">{round.waiting > 0 ? `Còn ${round.waiting} câu sẽ quay lại trong một, hai ngày tới.` : "Khi một đề đã công bố đáp án mà em có câu sai, câu đó sẽ nằm ở đây."}</p>
          <Link href="/" className={`${PRIMARY} mt-6`}>Về Hôm nay</Link>
        </section>
      )}
      {round && !item && round.done > 0 && <p className="mt-4 text-center text-sm text-gray-600">Từ trước tới nay em đã gỡ hẳn {round.done} câu.</p>}
    </div>
  );
}
