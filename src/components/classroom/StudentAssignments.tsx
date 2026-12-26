"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CheckCircle2, ChevronDown, ClipboardList, Clock3, FileText, Loader2, Lock, RotateCcw, Send } from "lucide-react";
import AssignmentPages, { type AssignmentPage } from "@/components/classroom/AssignmentPages";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import { useClassTabParam } from "@/components/classroom/ClassTabs";
import { useMediaQuery } from "@/lib/useMediaQuery";
import type { AssignmentFileView, ClassAssignmentView } from "@/utils/classroomTypes";
import { groupAssignments } from "@/utils/studentAssignments";

const PdfViewer = dynamic(() => import("@/components/classroom/PdfViewer"), { ssr: false, loading: () => <p role="status" className="p-6 text-sm text-gray-600">Đang mở đề bài…</p> });

const NONE = "";
const score = (value: number) => String(value).replace(".", ",");
const when = (value: string | null | undefined) => value ? new Date(value).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
type Draft = { files: AssignmentPage[]; note: string };
const EMPTY: Draft = { files: [], note: "" };

function RowStatus({ item, now }: { item: ClassAssignmentView; now: number }) {
  const mine = item.mySubmission;
  if (mine?.graded && typeof mine.score === "number") return <span className="font-semibold text-violet-800">Được {score(mine.score)}/{score(item.maxScore ?? 10)} điểm</span>;
  if (mine) return <span className="font-semibold text-emerald-800">Đã nộp {when(mine.submittedAt)}</span>;
  if (item.status !== "open") return <span className="text-gray-600">Đã khóa, em chưa nộp</span>;
  if (!item.dueAt) return <span className="text-gray-600">Không có hạn nộp</span>;
  const left = Date.parse(item.dueAt) - now;
  return <span className={left < 86_400_000 ? "font-semibold text-rose-700" : "text-gray-600"}>{now && left > 0 ? `Còn ${duration(left)} · ` : ""}<span className="whitespace-nowrap">hạn {when(item.dueAt)}</span></span>;
}

/**
 * Tab Bài tập của học sinh: danh sách gọn theo ba nhóm, mở từng bài để xem đề và nộp.
 * Điện thoại và iPad dọc mở ngay dưới dòng vừa chạm; màn rộng để danh sách bên trái.
 */
export default function StudentAssignments({ classId, assignments, saving, error, reload, upload, submit }: {
  classId: string;
  assignments: ClassAssignmentView[];
  saving: boolean;
  error: string;
  reload: () => Promise<unknown>;
  upload: (file: File, assignmentId: string) => Promise<AssignmentFileView>;
  /** Ném lỗi khi chưa nộp được; câu báo nằm ở `error`. */
  submit: (assignmentId: string, files: AssignmentFileView[], note: string) => Promise<void>;
}) {
  const now = useMinuteNow();
  const wide = useMediaQuery("(min-width: 1024px)");
  const linked = useClassTabParam("bai");
  const [picked, setPicked] = useState<{ id: string; linked: string | null } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(NONE);
  const [again, setAgain] = useState(NONE);
  const [previewId, setPreviewId] = useState(NONE);
  const [noteOpen, setNoteOpen] = useState(NONE);
  const detailRef = useRef<HTMLDivElement>(null);

  // Ảnh xem trước sống cùng cả tab: mở bài khác hay xoay iPad không làm mất ảnh vừa chụp.
  const previews = useRef(new Set<string>());
  useEffect(() => { const urls = previews.current; return () => urls.forEach((url) => URL.revokeObjectURL(url)); }, []);

  const groups = groupAssignments(assignments);
  const fallback = groups.todo[0]?.id ?? (wide ? (groups.submitted[0] ?? groups.missed[0])?.id : undefined) ?? NONE;
  const linkedId = linked && assignments.some((item) => item.id === linked) ? linked : null;
  // Chạm tay thắng đường dẫn, cho tới khi có đường dẫn mới (bấm "Nộp bài" ở Tổng quan).
  const activeId = picked && picked.linked === linked ? picked.id : linkedId ?? fallback;
  const active = assignments.find((item) => item.id === activeId);

  useEffect(() => {
    if (linkedId) document.getElementById(`bai-tap-${linkedId}`)?.scrollIntoView({ block: "start" });
  }, [linkedId]);

  const open = (id: string) => {
    setPicked({ id: !wide && id === activeId ? NONE : id, linked });
    setPreviewId(NONE);
    if (wide) detailRef.current?.scrollIntoView({ block: "nearest" });
  };

  const detail = (item: ClassAssignmentView) => {
    const mine = item.mySubmission;
    const draft = drafts[item.id] ?? EMPTY;
    const formOpen = item.status === "open" && (!mine || again === item.id || draft.files.length > 0);
    const change = (update: (current: Draft) => Draft) => setDrafts((current) => ({ ...current, [item.id]: update(current[item.id] ?? EMPTY) }));
    return (
      <div className="space-y-4">
        {item.description && <p className="whitespace-pre-wrap text-base leading-7 text-gray-700">{item.description}</p>}

        {mine && (
          <div className={`rounded-2xl border px-4 py-3 ${mine.graded ? "border-violet-200 bg-violet-50" : "border-emerald-200 bg-emerald-50"}`}>
            {mine.graded && typeof mine.score === "number"
              ? <p className="font-display text-2xl font-extrabold tabular-nums text-violet-900">{score(mine.score)}<span className="text-base font-bold"> / {score(item.maxScore ?? 10)} điểm</span></p>
              : <p className="flex items-center gap-2 text-base font-bold text-emerald-900"><CheckCircle2 size={18} className="shrink-0" aria-hidden="true" />Đã nộp lúc {when(mine.submittedAt)}</p>}
            {mine.graded
              ? <p className="mt-1 text-base leading-7 text-gray-700">{mine.comment?.replaceAll("$", "") || (mine.gradedByAi ? "AI đã chấm bài của em." : "Giáo viên đã chấm bài của em.")}</p>
              : <p className="mt-1 text-sm text-emerald-900">Giáo viên chưa chấm. Có điểm web sẽ báo cho em.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/student/classes/${classId}/assignments/${item.id}`} className="inline-flex min-h-11 items-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50">{mine.graded ? "Xem bài đã chấm" : "Xem bài đã nộp"}</Link>
              {item.status === "open" && !formOpen && <button type="button" onClick={() => setAgain(item.id)} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-gray-700 hover:bg-white"><RotateCcw size={16} aria-hidden="true" />Nộp lại</button>}
            </div>
          </div>
        )}

        {item.attachment?.downloadUrl && (
          <div>
            <button type="button" aria-expanded={previewId === item.id} onClick={async () => {
              if (previewId === item.id) { setPreviewId(NONE); return; }
              // Liên kết đề chỉ sống 1 giờ: xin liên kết mới rồi mới mở.
              await reload();
              setPreviewId(item.id);
            }} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 text-left text-sm font-semibold text-brand-900 hover:bg-brand-100">
              <FileText size={18} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{previewId === item.id ? "Đóng đề bài" : "Xem đề bài"}</span>
              <ChevronDown size={18} className={`shrink-0 transition-transform ${previewId === item.id ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {previewId === item.id && <div className="mt-2 h-[70dvh] min-h-80 overflow-hidden rounded-xl border border-gray-200"><PdfViewer key={item.attachment.downloadUrl} url={item.attachment.downloadUrl} title={`Đề bài: ${item.title}`} contained /></div>}
          </div>
        )}

        {formOpen && (
          <div className="space-y-3">
            {mine && <p className="text-sm font-semibold text-gray-700">Bài nộp lại sẽ thay thế bài cũ.</p>}
            <AssignmentPages pages={draft.files} disabled={saving} preferCamera={!wide} onBusyChange={(value) => setBusy(value ? item.id : NONE)}
              upload={(file) => upload(file, item.id)}
              onChange={(update) => change((current) => {
                const files = update(current.files);
                files.forEach((file) => { if (file.preview) previews.current.add(file.preview); });
                return { ...current, files };
              })} />
            {noteOpen === item.id || draft.note
              ? <label className="block text-sm font-semibold text-gray-700">Nhắn giáo viên<textarea rows={2} maxLength={1500} value={draft.note} onChange={(event) => { const note = event.target.value; change((current) => ({ ...current, note })); }} className="mt-1.5 w-full resize-y rounded-xl border border-gray-300 px-4 py-3 text-base font-normal outline-none focus:border-brand-500" /></label>
              : <button type="button" onClick={() => setNoteOpen(item.id)} className="min-h-11 text-sm font-semibold text-brand-800 underline underline-offset-4">Nhắn thêm cho giáo viên</button>}
            {draft.files.length > 0 && (
              <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 space-y-2 md:bottom-4">
                {/* Đứng ngay trên nút để em thấy liền, không khuất dưới danh sách ảnh. */}
                {error && <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700 shadow-[var(--shadow-lift)]">{error}</p>}
                <button type="button" disabled={saving || busy === item.id} onClick={async () => {
                  try {
                    await submit(item.id, draft.files.map(({ key, name, contentType, size }) => ({ key, name, contentType, size })), draft.note);
                    change(() => EMPTY);
                    setAgain(NONE);
                    setNoteOpen(NONE);
                    // Ở lại bài vừa nộp để em thấy chữ "Đã nộp", không nhảy sang bài khác.
                    setPicked({ id: item.id, linked });
                  } catch { /* lỗi hiện ngay phía trên, ảnh vẫn còn để nộp lại */ }
                }} className="edu-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold text-white disabled:opacity-60">
                  {saving ? <Loader2 size={17} className="motion-safe:animate-spin" aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}{saving ? "Đang nộp…" : `Nộp ${draft.files.length} trang`}
                </button>
              </div>
            )}
          </div>
        )}
        {item.status !== "open" && !mine && <p className="flex items-center gap-2 rounded-xl bg-gray-100 px-4 py-3 text-sm font-semibold text-gray-700"><Lock size={16} className="shrink-0" aria-hidden="true" />Đã hết hạn nộp. Cần nộp bù, em nhắn giáo viên mở lại.</p>}
      </div>
    );
  };

  if (assignments.length === 0) {
    return <div className="rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center text-base text-gray-600"><ClipboardList className="mx-auto mb-3 h-8 w-8" aria-hidden="true" />Lớp chưa có bài tập nào.</div>;
  }

  const list = ([["Cần nộp", groups.todo], ["Đã nộp", groups.submitted], ["Đã khóa", groups.missed]] as const).filter(([, items]) => items.length > 0);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <div className="space-y-5">
        {list.map(([label, items]) => (
          <section key={label} aria-label={label}>
            <h3 className="mb-2 px-1 text-sm font-bold text-gray-700">{label} <span className="font-semibold text-gray-500">({items.length})</span></h3>
            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
              {items.map((item) => {
                const selected = item.id === activeId;
                const waiting = item.status === "open" && !item.mySubmission;
                return (
                  <li key={item.id} id={`bai-tap-${item.id}`} className="scroll-mt-40">
                    <button type="button" aria-expanded={wide ? undefined : selected} aria-current={wide && selected ? "true" : undefined} onClick={() => open(item.id)}
                      className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ${selected && wide ? "bg-brand-50" : "hover:bg-gray-50"}`}>
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${waiting ? "bg-amber-100 text-amber-800" : item.mySubmission ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-600"}`}>
                        {waiting ? <Clock3 size={17} aria-hidden="true" /> : item.mySubmission ? <CheckCircle2 size={17} aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-base font-bold leading-6 text-gray-900">{item.title}</span>
                        <span className="mt-0.5 block text-sm leading-5"><RowStatus item={item} now={now} /></span>
                      </span>
                      <ChevronDown size={18} className={`shrink-0 text-gray-500 transition-transform ${wide ? "-rotate-90" : selected ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                    {!wide && selected && <div className="px-4 pb-4 pt-1">{detail(item)}</div>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {wide && active && (
        <div ref={detailRef} className="scroll-mt-40 rounded-2xl border border-gray-200 bg-white p-6">
          <h3 className="font-display text-xl font-extrabold text-gray-900">{active.title}</h3>
          <p className="mb-4 mt-1 text-sm"><RowStatus item={active} now={now} /></p>
          {detail(active)}
        </div>
      )}
    </div>
  );
}
