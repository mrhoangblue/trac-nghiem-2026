"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, Check, ChevronDown, Eraser, Hand, Highlighter, Loader2, Minus, PenLine, Plus, Redo2, Save, Send, Sparkles, Stamp, Type, Undo2,
} from "lucide-react";
import AdminGuard from "@/components/AdminGuard";
import StateIcon from "@/components/StateIcon";
import EssayAnnotator, { type AnnotationTool } from "@/components/essay/EssayAnnotator";
import { useEssayPages } from "@/components/essay/useEssayPages";
import { useAuth } from "@/lib/AuthContext";
import type { AiAssignmentResult } from "@/utils/aiGradingTypes";
import { ESSAY_STAMPS, type EssayAnnotations, type EssayFileView, type EssayStampKind } from "@/utils/essayTypes";

interface RosterItem {
  studentId: string;
  studentName: string;
  submittedAt: string | null;
  fileCount: number;
  graded: boolean;
  score: number | null;
  hasAi: boolean;
}

interface Current {
  studentId: string;
  studentName: string;
  studentEmail: string;
  files: EssayFileView[];
  note: string;
  submittedAt: string | null;
  graded: boolean;
  grade: { score: number | null; comment: string } | null;
  annotations: EssayAnnotations | null;
  ai: AiAssignmentResult | null;
}

interface Payload {
  assignment: { id: string; title: string; description: string; maxScore: number; gradingGuide?: string };
  aiConfigured: boolean;
  roster: RosterItem[];
  current: Current | null;
}

const TOOLS: Array<{ value: AnnotationTool; label: string; shortcut: string; icon: typeof Hand }> = [
  { value: "hand", label: "Cuộn", shortcut: "V", icon: Hand },
  { value: "pen", label: "Bút", shortcut: "P", icon: PenLine },
  { value: "highlighter", label: "Dạ quang", shortcut: "H", icon: Highlighter },
  { value: "text", label: "Chữ", shortcut: "T", icon: Type },
  { value: "stamp", label: "Dấu", shortcut: "S", icon: Stamp },
  { value: "eraser", label: "Tẩy", shortcut: "E", icon: Eraser },
];
const COLORS = ["#e11d48", "#2563eb", "#16a34a"];
const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5];
const fmt = (value: number | null | undefined) => (value ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const AI_ERRORS: Record<string, string> = {
  RATE_LIMITED: "AI đang quá tải hoặc hết lượt miễn phí. Thử lại sau ít phút.",
  FILES_TOO_LARGE: "Bài nộp quá nặng để gửi cho AI.",
  AI_NOT_CONFIGURED: "Chưa cấu hình khoá AI trên máy chủ.",
  NO_FILES: "Bài nộp không có tệp ảnh/PDF để AI đọc.",
  ALREADY_RUNNING: "AI đang chấm bài này, đợi một chút rồi tải lại.",
};
const CONFIDENCE = { high: "Chắc chắn", medium: "Khá chắc", low: "Cần xem kỹ" } as const;

function Workspace() {
  const { classId, assignmentId } = useParams<{ classId: string; assignmentId: string }>();
  const selectedId = useSearchParams().get("s");
  const router = useRouter();
  const { user } = useAuth();
  const base = `/api/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/grading`;

  const [data, setData] = useState<Payload | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<{ past: EssayAnnotations[]; present: EssayAnnotations; future: EssayAnnotations[] }>({ past: [], present: {}, future: [] });
  const [score, setScore] = useState("");
  const [comment, setComment] = useState("");
  const [tool, setTool] = useState<AnnotationTool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [stamp, setStamp] = useState<EssayStampKind>("check");
  const [penOnly, setPenOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState<"draft" | "final" | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const current = data?.current && data.current.studentId === selectedId && loadedId === selectedId ? data.current : null;
  const { pages, loading: pagesLoading, error: pagesError } = useEssayPages(current?.files ?? null);
  const max = data?.assignment.maxScore ?? 10;

  const call = useCallback(async (url: string, init: RequestInit = {}) => {
    if (!user) throw new Error("UNAUTHENTICATED");
    const response = await fetch(url, { ...init, cache: "no-store", headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${await user.getIdToken()}` } });
    const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok) throw new Error(String(payload?.error ?? "REQUEST_FAILED"));
    return payload;
  }, [user]);

  const load = useCallback(async (studentId: string | null, keepForm = false) => {
    const payload = await call(`${base}${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ""}`) as unknown as Payload;
    setData(payload);
    setLoadedId(studentId);
    if (keepForm) return payload;
    const item = payload.current;
    setHistory({ past: [], present: item?.annotations ?? {}, future: [] });
    // Chưa có điểm lưu mà AI đã chấm nháp thì điền sẵn để thầy cô duyệt.
    const fromAi = !item?.grade && item?.ai && !item.ai.unreadable ? item.ai : null;
    setScore(item?.grade?.score != null ? String(item.grade.score) : fromAi ? String(fromAi.score) : "");
    setComment(item?.grade ? item.grade.comment : fromAi?.comment ?? "");
    setDirty(Boolean(fromAi));
    setNotice(fromAi ? "Đã điền sẵn điểm và nhận xét do AI đề xuất. Thầy cô xem lại rồi lưu." : "");
    return payload;
  }, [base, call]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      try {
        const payload = await load(selectedId);
        if (!cancelled && !selectedId && payload.roster.length) router.replace(`?s=${encodeURIComponent(payload.roster[0].studentId)}`);
      } catch (reason) {
        if (!cancelled) setError((reason as Error).message === "FORBIDDEN" ? "Thầy cô không có quyền chấm bài tập của lớp này." : "Không tải được bài nộp.");
      }
    })();
    return () => { cancelled = true; };
  }, [load, router, selectedId, user]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const changeAnnotations = useCallback((next: EssayAnnotations) => {
    setHistory((state) => ({ past: [...state.past.slice(-99), state.present], present: next, future: [] }));
    setDirty(true);
  }, []);
  const undo = useCallback(() => setHistory((state) => state.past.length ? { past: state.past.slice(0, -1), present: state.past[state.past.length - 1], future: [state.present, ...state.future] } : state), []);
  const redo = useCallback(() => setHistory((state) => state.future.length ? { past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) } : state), []);
  const addPoints = useCallback((kind: EssayStampKind) => {
    const points = ESSAY_STAMPS[kind].points;
    if (!points) return;
    setScore((value) => String(Math.min(max, Math.round((Number(value.replace(",", ".")) || 0) * 100 + points * 100) / 100)));
    setDirty(true);
  }, [max]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
        return;
      }
      const match = TOOLS.find((item) => item.shortcut.toLowerCase() === event.key.toLowerCase());
      if (match && !event.metaKey && !event.ctrlKey) setTool(match.value);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [redo, undo]);

  const numeric = score.trim() === "" ? null : Number(score.replace(",", "."));
  const invalid = numeric !== null && (!Number.isFinite(numeric) || numeric < 0 || numeric > max);

  const openStudent = (studentId: string) => {
    if (dirty && !window.confirm("Bài đang chấm chưa lưu. Chuyển sang bài khác và bỏ thay đổi?")) return;
    setDirty(false);
    router.replace(`?s=${encodeURIComponent(studentId)}`);
  };

  const save = async (final: boolean) => {
    if (!current || invalid || (final && numeric === null)) return;
    setSaving(final ? "final" : "draft");
    setNotice("");
    try {
      await call(base, { method: "PUT", body: JSON.stringify({ studentId: current.studentId, submittedAt: current.submittedAt, score: numeric, comment, annotations: history.present, final }) });
      setDirty(false);
      const payload = await load(current.studentId, true);
      if (final) {
        const next = payload.roster.find((item) => !item.graded && item.studentId !== current.studentId);
        setNotice(next ? "Đã công bố điểm. Chuyển sang bài chờ chấm tiếp theo…" : "Đã công bố điểm cho học sinh. Không còn bài nào chờ chấm.");
        if (next) router.replace(`?s=${encodeURIComponent(next.studentId)}`);
      } else {
        setNotice(current.graded ? "Đã lưu nháp. Học sinh vẫn thấy điểm cũ cho tới khi thầy cô công bố lại." : "Đã lưu nháp. Học sinh chưa thấy điểm.");
      }
    } catch (error) {
      setNotice(error instanceof Error && error.message === "SUBMISSION_CHANGED" ? "Học sinh đã nộp lại hoặc bài đã thay đổi. Tải lại bài trước khi chấm tiếp." : "Lưu không thành công. Kiểm tra mạng rồi thử lại.");
    } finally {
      setSaving(null);
    }
  };

  const runAi = async () => {
    if (!current) return;
    setAiBusy(true);
    setNotice("");
    try {
      const payload = await call(base, { method: "POST", body: JSON.stringify({ studentId: current.studentId }) }) as { result?: AiAssignmentResult } | null;
      const result = payload?.result;
      await load(current.studentId, true);
      if (result && !result.unreadable) {
        setScore(String(result.score));
        setComment(result.comment);
        setDirty(true);
        setNotice("AI đã chấm nháp và điền điểm đề xuất. Thầy cô xem lại rồi lưu.");
      } else if (result) setNotice("AI không đọc được bài làm này. Thầy cô chấm tay giúp.");
    } catch (reason) {
      setNotice(AI_ERRORS[(reason as Error).message] ?? "AI chấm không thành công. Thử lại sau.");
    } finally {
      setAiBusy(false);
    }
  };

  if (error) {
    return <div className="mx-auto max-w-md px-4 py-24 text-center"><StateIcon icon="alert" /><p className="mt-4 font-semibold text-gray-800">{error}</p><Link href={`/teacher/classes/${classId}`} className="mt-6 inline-flex rounded-xl bg-brand-600 px-5 py-3 font-bold text-white">Về lớp học</Link></div>;
  }
  if (!data) {
    return <p role="status" className="flex items-center justify-center py-24 text-sm text-gray-500"><Loader2 size={18} className="mr-2 animate-spin" aria-hidden="true" />Đang tải bài nộp…</p>;
  }

  const pending = data.roster.filter((item) => !item.graded).length;
  const ai = current?.ai ?? null;

  return (
    <main className="workspace-page mx-auto w-full max-w-[1500px] px-3 py-5 sm:px-5">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <Link href={`/teacher/classes/${classId}?tab=assignments`} aria-label="Về lớp học" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"><ArrowLeft size={18} aria-hidden="true" /></Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-brand-600">Chấm bài tập · còn {pending}/{data.roster.length} bài chờ chấm · thang {fmt(max)} điểm</p>
          <h1 className="truncate font-display text-lg font-extrabold text-gray-900 sm:text-xl">{data.assignment.title}</h1>
        </div>
        {data.roster.length > 0 && (
          <label className="relative w-full min-w-0 lg:w-80">
            <span className="sr-only">Chọn bài nộp</span>
            <select value={selectedId ?? ""} onChange={(event) => openStudent(event.target.value)} className="h-11 w-full appearance-none truncate rounded-xl border border-gray-200 bg-white pl-3 pr-9 text-sm font-semibold text-gray-800 outline-none focus:border-brand-400">
              {data.roster.map((item) => (
                <option key={item.studentId} value={item.studentId}>
                  {item.graded ? `Đã chấm ${fmt(item.score)}` : item.hasAi ? "Chờ duyệt (AI đã chấm)" : "Chờ chấm"} · {item.studentName} · {item.fileCount} tệp
                </option>
              ))}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          </label>
        )}
      </header>

      {data.roster.length === 0 ? (
        <div className="rounded-3xl border border-gray-200 bg-white px-6 py-16 text-center">
          <StateIcon icon="inbox" tone="muted" className="mx-auto" />
          <p className="mt-4 font-semibold text-gray-800">Chưa có học sinh nào nộp bài tập này.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section aria-label="Bài làm" className="min-w-0">
            <div role="toolbar" aria-label="Công cụ chấm" className="sticky top-16 z-20 mb-3 flex flex-wrap items-center gap-1.5 rounded-2xl border border-gray-200 bg-white/95 p-1.5 shadow-sm backdrop-blur">
              {TOOLS.map(({ value, label, shortcut, icon: Icon }) => (
                <button key={value} type="button" onClick={() => setTool(value)} aria-pressed={tool === value} title={`${label} (${shortcut})`}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold transition ${tool === value ? "bg-brand-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-100"}`}>
                  <Icon size={17} aria-hidden="true" /><span className="hidden xl:inline">{label}</span>
                </button>
              ))}
              <span className="mx-1 h-6 w-px bg-gray-200" aria-hidden="true" />
              {COLORS.map((value) => (
                <button key={value} type="button" onClick={() => setColor(value)} aria-label={`Màu ${value}`} aria-pressed={color === value}
                  className={`h-8 w-8 rounded-full ring-2 ring-offset-2 transition ${color === value ? "ring-gray-900" : "ring-transparent"}`} style={{ background: value }} />
              ))}
              {tool === "stamp" && (
                <>
                  <span className="mx-1 h-6 w-px bg-gray-200" aria-hidden="true" />
                  {(Object.keys(ESSAY_STAMPS) as EssayStampKind[]).map((kind) => (
                    <button key={kind} type="button" onClick={() => setStamp(kind)} aria-pressed={stamp === kind}
                      className={`h-10 min-w-10 rounded-xl px-2 text-sm font-extrabold transition ${stamp === kind ? "bg-rose-50 text-rose-700 ring-1 ring-rose-300" : "text-gray-600 hover:bg-gray-100"}`}>
                      {ESSAY_STAMPS[kind].label}
                    </button>
                  ))}
                </>
              )}
              <span className="ml-auto flex items-center gap-1">
                <button type="button" onClick={undo} disabled={!history.past.length} aria-label="Hoàn tác (Ctrl+Z)" className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100 disabled:opacity-30"><Undo2 size={17} aria-hidden="true" /></button>
                <button type="button" onClick={redo} disabled={!history.future.length} aria-label="Làm lại (Ctrl+Shift+Z)" className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100 disabled:opacity-30"><Redo2 size={17} aria-hidden="true" /></button>
                <button type="button" onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])} aria-label="Thu nhỏ" className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100"><Minus size={17} aria-hidden="true" /></button>
                <span className="w-11 text-center text-xs font-semibold tabular-nums text-gray-500">{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])} aria-label="Phóng to" className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100"><Plus size={17} aria-hidden="true" /></button>
              </span>
              <label className="flex basis-full items-center gap-2 px-2 pb-1 text-xs text-gray-500 sm:basis-auto sm:pb-0">
                <input type="checkbox" checked={penOnly} onChange={(event) => setPenOnly(event.target.checked)} className="h-4 w-4 accent-brand-600" />
                Chỉ vẽ bằng bút cảm ứng (ngón tay để cuộn)
              </label>
            </div>

            <div className="overflow-x-auto rounded-3xl border border-gray-200 bg-gray-100/80 px-3 pb-8 sm:px-6">
              <div className="mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: zoom <= 1 ? 900 : undefined, minWidth: zoom > 1 ? `${zoom * 100}%` : undefined }}>
                {!current || pagesLoading ? (
                  <p role="status" className="flex items-center justify-center py-24 text-sm text-gray-500"><Loader2 size={18} className="mr-2 animate-spin" aria-hidden="true" />Đang mở bài làm…</p>
                ) : pages.length === 0 ? (
                  <div className="py-16 text-center text-sm text-gray-500">
                    <p>{pagesError || "Bài nộp không có trang ảnh/PDF nào hiển thị được."}</p>
                    {current.files.length > 0 && <ul className="mt-3 space-y-1">{current.files.map((file) => <li key={file.key}><a href={file.url} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">{file.name}</a></li>)}</ul>}
                  </div>
                ) : (
                  <EssayAnnotator pages={pages} annotations={history.present} onChange={changeAnnotations} tool={tool} color={color} stamp={stamp} penOnly={penOnly} onStampPlaced={addPoints} />
                )}
              </div>
            </div>
          </section>

          <aside aria-label="Phiếu chấm" className="min-w-0 space-y-3 lg:sticky lg:top-16">
            <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-[var(--shadow-soft)]">
              <p className="truncate font-display font-bold text-gray-900">{current?.studentName ?? "Học sinh"}</p>
              <p className="truncate text-xs text-gray-500">{current?.studentEmail}{current?.submittedAt ? ` · nộp ${new Date(current.submittedAt).toLocaleString("vi-VN")}` : ""}</p>
              {current?.note && <p className="mt-3 rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-700"><b>Ghi chú của học sinh:</b> {current.note}</p>}
              <label className="mt-4 block text-sm font-bold text-gray-700">Điểm <span className="font-normal text-gray-500">(tối đa {fmt(max)})</span>
                <input inputMode="decimal" value={score} onChange={(event) => { setScore(event.target.value); setDirty(true); }} aria-invalid={invalid}
                  className={`mt-1.5 w-full rounded-xl border-2 bg-white px-4 py-3 font-display text-2xl font-extrabold tabular-nums outline-none ${invalid ? "border-danger-400 text-danger-700" : "border-gray-200 text-gray-900 focus:border-brand-500"}`} />
              </label>
              {invalid && <p role="alert" className="mt-1 text-xs font-semibold text-danger-700">Điểm phải từ 0 đến {fmt(max)}.</p>}
              <label className="mt-3 block text-sm font-bold text-gray-700">Nhận xét
                <textarea rows={4} maxLength={4000} value={comment} onChange={(event) => { setComment(event.target.value); setDirty(true); }} className="mt-1.5 w-full resize-y rounded-xl border-2 border-gray-200 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-brand-500" />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void save(false)} disabled={!current || Boolean(saving) || invalid} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-gray-200 px-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                  {saving === "draft" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}Lưu nháp
                </button>
                <button type="button" onClick={() => void save(true)} disabled={!current || Boolean(saving) || invalid || numeric === null} className="edu-btn inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl px-3 text-sm font-semibold text-white disabled:opacity-50">
                  {saving === "final" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : current?.graded ? <Check size={16} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}{current?.graded ? "Công bố lại" : "Công bố điểm"}
                </button>
              </div>
              {notice && <p role="status" className="mt-2 text-xs leading-5 text-gray-600">{notice}</p>}
            </div>

            {data.aiConfigured && (
              <div className="rounded-3xl border border-violet-200 bg-white p-4 shadow-[var(--shadow-soft)]">
                <button type="button" onClick={() => void runAi()} disabled={aiBusy || !current || current.files.length === 0} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-violet-600 px-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50">
                  {aiBusy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}{ai ? "AI chấm lại" : "Chấm bằng AI"}
                </button>
                <p role="status" className="mt-2 text-[11px] leading-5 text-gray-500">
                  {aiBusy ? "AI đang đọc bài làm, thường mất 10–40 giây…" : ai ? `AI chấm nháp lúc ${new Date(ai.gradedAtMillis).toLocaleString("vi-VN")}. Chỉ là gợi ý, học sinh chưa thấy.` : data.assignment.gradingGuide ? "AI đọc bài làm và chấm nháp theo hướng dẫn chấm của thầy cô." : "Bài tập chưa có hướng dẫn chấm nên AI sẽ tự giải và chấm, kết quả kém tin cậy hơn."}
                </p>
                {ai && (
                  <div className="mt-3 border-t border-violet-100 pt-3">
                    <p className="flex items-baseline justify-between text-sm"><span className="font-bold text-gray-900">AI đề xuất: {fmt(ai.score)}/{fmt(ai.maxScore)}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${ai.unreadable || ai.confidence === "low" ? "bg-amber-100 text-amber-800" : "bg-violet-100 text-violet-800"}`}>{ai.unreadable ? "Không đọc được" : CONFIDENCE[ai.confidence]}</span></p>
                    {ai.comment && <p className="mt-2 text-xs leading-5 text-gray-700">{ai.comment}</p>}
                    {ai.items.length > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {ai.items.map((item, index) => (
                          <li key={index} className="rounded-xl bg-gray-50 px-3 py-2 text-xs leading-5 text-gray-700">
                            <span className="flex justify-between gap-2 font-semibold text-gray-900"><span>{item.label}</span><span className="shrink-0 tabular-nums">{fmt(item.awarded)}/{fmt(item.max)}</span></span>
                            {item.evidence && <span className="text-gray-600">{item.evidence}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!ai.unreadable && <button type="button" onClick={() => { setScore(String(ai.score)); setComment(ai.comment); setDirty(true); }} className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-violet-200 text-sm font-semibold text-violet-800 hover:bg-violet-50">Dùng điểm và nhận xét của AI</button>}
                  </div>
                )}
              </div>
            )}

            {(data.assignment.gradingGuide || data.assignment.description) && (
              <details className="rounded-3xl border border-gray-200 bg-white p-4 shadow-[var(--shadow-soft)]" open={Boolean(data.assignment.gradingGuide)}>
                <summary className="cursor-pointer text-sm font-bold text-gray-900">{data.assignment.gradingGuide ? "Hướng dẫn chấm" : "Đề bài"}</summary>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700">{data.assignment.gradingGuide || data.assignment.description}</p>
              </details>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}

export default function AssignmentGradingPage() {
  return (
    <AdminGuard>
      <Suspense fallback={null}><Workspace /></Suspense>
    </AdminGuard>
  );
}
