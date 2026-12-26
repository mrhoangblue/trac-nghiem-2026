"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RotateCcw, Search, X } from "lucide-react";
import { GRADE_LEVELS } from "@/components/Sidebar";
import ExamRow from "@/components/student/ExamRow";
import type { CatalogExam } from "@/lib/useExamCatalog";
import { gradeHref } from "@/lib/seo";
import { matchesSearch, otherGradeMatches, sortCatalog } from "@/utils/examCatalog";

const withSearch = (href: string, query: string) => query.trim() ? `${href}?q=${encodeURIComponent(query.trim())}` : href;
const SHORT: Record<string, string> = { "Thi Thử TN THPT": "Thi thử TN" };

/** Kho đề của học sinh: tìm và lọc khối luôn nằm trên cùng, đề là các dòng gọn. */
export default function StudentLibrary({ grade, ownGrade, exams, loading, error, reload, search, onSearch, type, onType }: {
  grade: string | null;
  ownGrade: string | null;
  exams: CatalogExam[];
  loading: boolean;
  error: string | null;
  reload: () => void;
  search: string;
  onSearch: (query: string) => void;
  type: string | null;
  onType: (type: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLElement>(null);
  const [showClosed, setShowClosed] = useState(false);
  useEffect(() => {
    chipsRef.current?.querySelector<HTMLElement>("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [grade]);

  const inGrade = exams.filter((exam) => !grade || exam.gradeLevel === grade);
  const types = [...new Set(inGrade.map((exam) => exam.examType).filter((item): item is string => Boolean(item)))];
  const activeType = type && types.includes(type) ? type : null;
  const found = sortCatalog(inGrade, grade ? null : ownGrade).filter((exam) => matchesSearch(exam.title, search) && (!activeType || exam.examType === activeType));
  // Đề đã đóng mà em chưa làm thì chưa làm được: gập lại, trừ khi em đang tìm đích danh.
  const closed = search.trim() ? [] : found.filter((exam) => exam.status === "closed" && !exam.submissionId);
  const shown = closed.length ? found.filter((exam) => !closed.includes(exam)) : found;
  const elsewhere = grade && search.trim() && found.length === 0 ? otherGradeMatches(exams, grade, search) : [];
  const chip = (active: boolean) => `inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold ${active ? "border-indigo-700 bg-indigo-700 text-white" : "border-gray-300 bg-white text-gray-800 hover:border-indigo-400"}`;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-8 sm:pt-8">
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">Kho đề</h1>
        <label className="sticky top-[4.5rem] z-20 mt-3 flex min-h-12 items-center gap-3 rounded-2xl border border-gray-300 bg-white pl-4 focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-200">
          <Search size={19} aria-hidden="true" className="shrink-0 text-gray-600" />
          <input ref={inputRef} type="text" inputMode="search" enterKeyHint="search" value={search} onChange={(event) => onSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} aria-label="Tìm theo tên đề thi" placeholder="Tìm theo tên đề…" className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none" />
          {search && <button type="button" aria-label="Xóa từ khóa" onClick={() => { onSearch(""); inputRef.current?.focus(); }} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} aria-hidden="true" /></button>}
        </label>
        <nav ref={chipsRef} aria-label="Lọc theo khối lớp" className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
          <Link href={withSearch("/de-thi", search)} aria-current={!grade ? "page" : undefined} className={chip(!grade)}>Tất cả</Link>
          {GRADE_LEVELS.map((item) => <Link key={item} href={withSearch(gradeHref(item), search)} aria-current={grade === item ? "page" : undefined} className={chip(grade === item)}>{SHORT[item] ?? item}</Link>)}
        </nav>

      <div className="mt-2 flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm font-semibold text-gray-700">{loading ? "Đang tải kho đề…" : error ? "" : `${shown.length} đề${search.trim() ? ` có tên “${search.trim()}”` : ""}`}</p>
        {types.length > 1 && (
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700"><span className="sr-only">Loại đề</span>
            <select value={activeType ?? ""} onChange={(event) => onType(event.target.value || null)} className="min-h-11 max-w-[14rem] rounded-xl border border-gray-300 bg-white px-3 text-sm font-semibold">
              <option value="">Mọi loại đề</option>
              {types.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        )}
      </div>

      {error ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4 text-sm font-semibold text-danger-700">
          <p>{error}</p><button type="button" onClick={reload} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-danger-200 bg-white px-4"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
        </div>
      ) : loading ? (
        <div aria-hidden="true" className="mt-3 grid gap-3 motion-safe:animate-pulse lg:grid-cols-2">{[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="h-[5.5rem] rounded-2xl bg-gray-200/70" />)}</div>
      ) : (
        <>
          {found.length === 0 && (
            <div className="mt-3 rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
              <p className="text-base font-bold text-gray-900">{search.trim() ? `Không có đề nào tên “${search.trim()}”${grade ? ` ở ${grade}` : ""}` : "Mục này chưa có đề"}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {elsewhere.map((item) => <Link key={item.grade} href={withSearch(gradeHref(item.grade), search)} className={chip(true)}>Xem {item.count} đề ở {item.grade}</Link>)}
                {search.trim() ? <button type="button" onClick={() => onSearch("")} className={chip(false)}>Xóa từ khóa</button> : <Link href="/de-thi" className={chip(false)}>Xem tất cả đề</Link>}
              </div>
            </div>
          )}
          <ul className="mt-1 grid gap-3 lg:grid-cols-2">{shown.map((exam) => <li key={exam.id}><ExamRow exam={exam} /></li>)}</ul>
          {closed.length > 0 && (
            <div className="mt-6">
              <button type="button" aria-expanded={showClosed} onClick={() => setShowClosed((value) => !value)} className="min-h-11 text-sm font-semibold text-gray-700 underline underline-offset-4">{showClosed ? "Ẩn đề đã đóng" : `Xem ${closed.length} đề đã đóng`}</button>
              {showClosed && <ul className="mt-2 grid gap-3 lg:grid-cols-2">{closed.map((exam) => <li key={exam.id}><ExamRow exam={exam} /></li>)}</ul>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
