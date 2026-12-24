"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, PenLine } from "lucide-react";
import { findUnclassifiedQuestions, resolveUnclassified } from "@/utils/unclassifiedQuestions";
import { processLatexText } from "@/utils/textProcessor";

const VISIBLE = 6;

/** Câu chưa rõ là trả lời ngắn hay tự luận: giáo viên chọn loại ngay tại chỗ. */
export default function UnclassifiedPanel({ source, onResolve }: { source: string; onResolve: (source: string) => void }) {
  const questions = useMemo(() => findUnclassifiedQuestions(source), [source]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [invalid, setInvalid] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  if (questions.length === 0) return null;

  const toEssay = (numbers: number[]) => onResolve(resolveUnclassified(source, numbers, { type: "essay" }));
  const saveAnswer = (number: number) => {
    const next = resolveUnclassified(source, [number], { type: "short_answer", answer: answers[number] ?? "" });
    if (next === source) { setInvalid(number); return; }
    setInvalid(null);
    onResolve(next);
  };

  return (
    <section aria-labelledby="unclassified-title" className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id="unclassified-title" role="status" className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
            <AlertTriangle size={16} className="shrink-0 text-amber-600" aria-hidden="true" />{questions.length} câu chưa rõ loại
          </h3>
          <p className="mt-1 text-xs leading-5 text-amber-900">Các câu này không có phương án và không có đáp án. Nhập đáp án nếu là câu trả lời ngắn, hoặc chuyển sang tự luận.</p>
        </div>
        {questions.length > 1 && (
          <button type="button" onClick={() => toEssay(questions.map((question) => question.number))} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 text-sm font-semibold text-amber-950 transition hover:bg-amber-100">
            <PenLine size={15} aria-hidden="true" />Tất cả là tự luận
          </button>
        )}
      </div>
      <ul className="mt-3 space-y-2">
        {(showAll ? questions : questions.slice(0, VISIBLE)).map((question) => (
          <li key={question.number} className="rounded-xl bg-white p-3 ring-1 ring-amber-200/70">
            <p className="line-clamp-2 text-sm leading-6 text-gray-800"><b className="font-semibold">Khối {question.number}.</b> {processLatexText(question.excerpt)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`unclassified-${question.number}`}>Đáp án ngắn của khối {question.number}</label>
              <input
                id={`unclassified-${question.number}`}
                value={answers[question.number] ?? ""}
                onChange={(event) => { setAnswers((state) => ({ ...state, [question.number]: event.target.value })); setInvalid(null); }}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveAnswer(question.number); } }}
                aria-invalid={invalid === question.number}
                placeholder="Đáp án ngắn, ví dụ 2,5"
                className="h-11 min-w-0 flex-1 basis-40 rounded-xl border border-gray-300 bg-white px-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:text-sm"
              />
              <button type="button" disabled={!(answers[question.number] ?? "").trim()} onClick={() => saveAnswer(question.number)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3.5 text-sm font-semibold text-gray-700 transition hover:border-brand-300 disabled:opacity-50">
                <Check size={15} aria-hidden="true" />Trả lời ngắn
              </button>
              <button type="button" onClick={() => toEssay([question.number])} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 text-sm font-semibold text-violet-800 transition hover:bg-violet-100">
                <PenLine size={15} aria-hidden="true" />Tự luận
              </button>
            </div>
            {invalid === question.number && <p role="alert" className="mt-1.5 text-xs font-semibold text-danger-700">Đáp án bị lệch ngoặc nhọn hoặc có dấu %. Sửa lại rồi bấm Trả lời ngắn.</p>}
          </li>
        ))}
      </ul>
      {questions.length > VISIBLE && !showAll && (
        <button type="button" onClick={() => setShowAll(true)} className="mt-2 min-h-11 px-1 text-sm font-semibold text-amber-950 underline underline-offset-4">Xem thêm {questions.length - VISIBLE} câu</button>
      )}
    </section>
  );
}
