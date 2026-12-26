"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ListChecks, Lock, MessagesSquare, Trophy, X } from "lucide-react";
import Sheet, { PanelHead } from "@/components/Sheet";
import { useHistoryLayer } from "@/lib/useHistoryLayer";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { resourceBlocker } from "@/utils/courseProgress";
import type { ClassCourseLesson, ClassCourseResource } from "@/utils/classroomTypes";

const TOC_KEY = "lesson-toc-open";
const readTocChoice = () => { try { return window.localStorage.getItem(TOC_KEY); } catch { return null; } };

/** Mục lục: từng bài học và nội dung bên trong, mục khóa nói rõ cần học gì trước. */
function Curriculum({ lessons, completed, locks, activeId, onSelect }: {
  lessons: ClassCourseLesson[];
  completed: Set<string>;
  /** Giáo viên xem thì không khóa mục nào. */
  locks: boolean;
  activeId: string | null;
  onSelect: (resourceId: string) => void;
}) {
  const [asked, setAsked] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [activeId]);
  return (
    <div ref={listRef} className="divide-y divide-gray-200">
      {lessons.map((lesson, index) => {
        const done = lesson.resources.filter((resource) => completed.has(resource.id)).length;
        return (
          <section key={lesson.id} className="py-3">
            <h3 className="flex items-baseline justify-between gap-3 px-4 pb-1.5 text-sm font-bold leading-5 text-gray-900">
              <span className="min-w-0">{index + 1}. {lesson.title}</span>
              {locks && lesson.resources.length > 0 && <span className={`shrink-0 text-[13px] font-semibold tabular-nums ${done === lesson.resources.length ? "text-emerald-800" : "text-gray-600"}`}>{done}/{lesson.resources.length}</span>}
            </h3>
            <ol>
              {lesson.resources.map((resource) => {
                const before = locks ? resourceBlocker(lessons, resource.id, completed) : null;
                const active = resource.id === activeId;
                const isDone = completed.has(resource.id);
                const hint = before ? before.type === "exam" && before.passScore
                  ? `Mở khi đạt ${String(before.passScore).replace(".", ",")} điểm: ${before.title}`
                  : `Học xong “${before.title}” để mở` : null;
                return (
                  <li key={resource.id}>
                    <button
                      type="button" aria-current={active ? "step" : undefined} aria-disabled={before ? true : undefined}
                      onClick={() => { setAsked(before ? resource.id : null); if (!before) onSelect(resource.id); }}
                      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left ${active ? "bg-indigo-100" : before ? "" : "hover:bg-gray-100"}`}
                    >
                      <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${isDone ? "bg-emerald-600 text-white" : before ? "bg-gray-100 text-gray-600" : "border-2 border-indigo-300 bg-white"}`}>{isDone ? <Check size={15} strokeWidth={3} /> : before ? <Lock size={13} /> : null}</span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[15px] leading-5 ${active ? "font-bold text-indigo-950" : before ? "text-gray-600" : "font-medium text-gray-900"}`}>{resource.title}{isDone && <span className="sr-only"> (đã học)</span>}</span>
                        {hint && <span role={asked === resource.id ? "status" : undefined} className={`mt-0.5 block text-[13px] leading-5 ${asked === resource.id ? "font-semibold text-amber-900" : "text-gray-600"}`}>{hint}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {lesson.resources.length === 0 && <p className="px-4 py-2 text-sm text-gray-600">Bài này chưa có nội dung.</p>}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Màn học bài: tài liệu chiếm gần trọn màn hình, chỉ tài liệu cuộn.
 * Trên là tên mục, Mục lục, Hỏi đáp; dưới là Trước và nút học tiếp.
 */
export default function CoursePlayer({ courseTitle, backHref, lessons, completed, locks, active, prev, onSelect, viewer, videoLayout, discussion, action, notice, error, onDismissError }: {
  courseTitle: string;
  backHref: string;
  lessons: ClassCourseLesson[];
  completed: Set<string>;
  locks: boolean;
  active: ClassCourseResource | null;
  prev: ClassCourseResource | null;
  onSelect: (resourceId: string) => void;
  viewer: ReactNode;
  /** Video trên màn dọc: ghim phía trên, hỏi đáp ngay bên dưới. */
  videoLayout: boolean;
  discussion: ReactNode;
  action: ReactNode;
  notice: string | null;
  error: string | null;
  onDismissError: () => void;
}) {
  const wide = useMediaQuery("(min-width: 1024px) and (min-height: 501px)");
  const roomy = useMediaQuery("(min-width: 1280px)");
  const both = useMediaQuery("(min-width: 1440px)");
  const portrait = useMediaQuery("(orientation: portrait)");
  const [tocChoice, setTocChoice] = useState<string | null>(() => typeof window === "undefined" ? null : readTocChoice());
  const [askOpen, setAskOpen] = useState(false);
  const [sheet, setSheet] = useState<"toc" | "ask">("toc");
  const [sheetOpen, showSheet, hideSheet] = useHistoryLayer();
  const tocOpen = wide && (tocChoice ? tocChoice === "1" : roomy) && (both || !askOpen);
  const inlineAsk = videoLayout && portrait && !wide;

  const resources = lessons.flatMap((lesson) => lesson.resources);
  const position = resources.findIndex((resource) => resource.id === active?.id) + 1;
  const doneCount = resources.filter((resource) => completed.has(resource.id)).length;
  const lesson = lessons.find((item) => item.resources.some((resource) => resource.id === active?.id));

  const rememberToc = (open: boolean) => {
    setTocChoice(open ? "1" : "0");
    try { window.localStorage.setItem(TOC_KEY, open ? "1" : "0"); } catch { /* chỉ nhớ trong lần này */ }
  };
  const toggleToc = () => {
    if (!wide) { setSheet("toc"); showSheet(); return; }
    if (!tocOpen && !both) setAskOpen(false);
    rememberToc(!tocOpen);
  };
  const toggleAsk = () => {
    if (!wide) { setSheet("ask"); showSheet(); return; }
    setAskOpen((value) => !value);
  };
  const pick = (id: string) => { if (sheetOpen) hideSheet(); onSelect(id); };

  const curriculum = <Curriculum lessons={lessons} completed={completed} locks={locks} activeId={active?.id ?? null} onSelect={pick} />;
  const tool = (pressed: boolean) => `inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-semibold short:h-10 ${pressed ? "bg-indigo-100 text-indigo-900" : "text-gray-800 hover:bg-gray-100"}`;

  return (
    <div className="fixed inset-0 z-40 grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] bg-white short:grid-cols-[minmax(0,1fr)_auto] short:grid-rows-[auto_minmax(0,1fr)]">
      <header className="relative flex items-center gap-1 border-b border-gray-200 pl-[max(.25rem,env(safe-area-inset-left))] pr-1.5 pt-[env(safe-area-inset-top)] sm:gap-2">
        <Link href={backHref} aria-label="Về lớp học" className="inline-flex h-12 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-gray-800 hover:bg-gray-100 short:h-11"><ArrowLeft size={20} aria-hidden="true" /><span className="hidden lg:inline">Về lớp</span></Link>
        <div className="min-w-0 flex-1 py-1.5 short:py-0.5">
          <h1 className="truncate text-[15px] font-bold leading-5 text-gray-900">{active?.title ?? courseTitle}</h1>
          <p className="truncate text-[13px] leading-[1.125rem] text-gray-600 short:hidden">{position > 0 ? `Mục ${position}/${resources.length} · ${lesson?.title ?? courseTitle}` : courseTitle}</p>
        </div>
        {resources.length > 0 && <button type="button" onClick={toggleToc} aria-expanded={wide ? tocOpen : sheetOpen && sheet === "toc"} aria-label="Mục lục" className={tool(tocOpen)}><ListChecks size={20} aria-hidden="true" /><span className="hidden sm:inline short:hidden">Mục lục</span></button>}
        {active && !inlineAsk && <button type="button" onClick={toggleAsk} aria-expanded={wide ? askOpen : sheetOpen && sheet === "ask"} aria-label="Hỏi đáp" className={tool(wide && askOpen)}><MessagesSquare size={20} aria-hidden="true" /><span className="hidden sm:inline short:hidden">Hỏi đáp</span></button>}
        {locks && resources.length > 0 && (
          <div role="progressbar" aria-label="Đã học" aria-valuemin={0} aria-valuemax={resources.length} aria-valuenow={doneCount} className="absolute inset-x-0 -bottom-px h-[3px] bg-gray-200">
            <div className="h-full bg-emerald-600 transition-[width] duration-500" style={{ width: `${(doneCount / resources.length) * 100}%` }} />
          </div>
        )}
      </header>

      <div className="flex min-h-0 min-w-0 short:col-span-2 short:row-start-2">
        {tocOpen && <aside aria-label="Mục lục" className="flex w-[17.5rem] shrink-0 flex-col border-r border-gray-200 bg-gray-50"><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{curriculum}</div></aside>}
        <section aria-label={active?.title ?? courseTitle} className="flex min-w-0 flex-1 flex-col bg-gray-100">
          <div className={inlineAsk ? "aspect-video w-full shrink-0" : "min-h-0 flex-1 overflow-auto"}>{viewer}</div>
          {inlineAsk && <div className="min-h-0 flex-1 bg-white">{discussion}</div>}
        </section>
        {wide && active && <aside aria-label="Hỏi đáp" className={`w-[22.5rem] shrink-0 flex-col border-l border-gray-200 bg-white ${askOpen ? "flex" : "hidden"}`}><PanelHead title="Hỏi đáp" onClose={() => setAskOpen(false)} /><div className="min-h-0 flex-1">{askOpen && discussion}</div></aside>}
      </div>

      <footer className="border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] short:col-start-2 short:row-start-1 short:flex short:items-center short:border-b short:border-t-0 short:pb-0 short:pr-[env(safe-area-inset-right)]">
        {error && (
          <div role="alert" className="flex items-center gap-2 bg-rose-50 pl-4 text-sm font-semibold leading-5 text-rose-900 short:fixed short:inset-x-0 short:bottom-0 short:z-10">
            <p className="flex-1 py-2">{error}</p>
            <button type="button" onClick={onDismissError} aria-label="Ẩn thông báo" className="grid h-11 w-11 shrink-0 place-items-center"><X size={17} aria-hidden="true" /></button>
          </div>
        )}
        {notice && <p role="status" className="px-4 pt-2 text-center text-sm font-medium text-gray-700 sm:hidden short:hidden">{notice}</p>}
        <div className="flex items-center gap-2 px-2 py-1.5 sm:px-4 short:px-1.5 short:py-0.5">
          <button type="button" disabled={!prev} onClick={() => prev && onSelect(prev.id)} aria-label="Mục trước" className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-35 short:h-10"><ChevronLeft size={20} aria-hidden="true" /><span className="hidden sm:inline short:hidden">Mục trước</span></button>
          <p className="hidden min-w-0 flex-1 truncate text-center text-sm font-medium text-gray-700 sm:block short:hidden">{notice}</p>
          <div className="flex flex-1 justify-end sm:flex-none">{action}</div>
        </div>
      </footer>

      {!wide && <Sheet open={sheetOpen} onClose={hideSheet} title={sheet === "toc" ? "Mục lục" : "Hỏi đáp"} side={sheet === "toc" ? "left" : "right"}>
        <div hidden={sheet !== "toc"} className="min-h-[50dvh]">{curriculum}</div>
        {!inlineAsk && <div hidden={sheet !== "ask"} className="h-[calc(85dvh-3.5rem)] sm:h-full short:h-full">{discussion}</div>}
      </Sheet>}
    </div>
  );
}

export function NextButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return <button type="button" disabled={disabled} onClick={onClick} className="edu-btn inline-flex h-11 items-center gap-1.5 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-50 short:h-10">Mục tiếp<ChevronRight size={18} aria-hidden="true" /></button>;
}

export function CourseDone() {
  return <span className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white short:h-10"><Trophy size={17} aria-hidden="true" />Đã học xong khóa này</span>;
}
