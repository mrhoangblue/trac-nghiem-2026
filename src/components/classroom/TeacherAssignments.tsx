"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, ChevronDown, ClipboardList, Eye, FileUp, Loader2, Lock, LockOpen, PenLine, Plus, Sparkles } from "lucide-react";
import ActionMenu from "@/components/ActionMenu";
import FormDialog from "@/components/FormDialog";
import Switch from "@/components/Switch";
import { Field, inputClass } from "@/components/exam-editor/EditorKit";
import DueField from "@/components/classroom/DueField";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import { selectClassTab, useClassTabParam } from "@/components/classroom/ClassTabs";
import { groupAssignments, toLocalInput, ungraded } from "@/utils/teacherClass";
import type { AssignmentFileView, ClassAssignmentView } from "@/utils/classroomTypes";

const MAX_PDF = 25 * 1024 * 1024;
const EMPTY = { title: "", description: "", dueAt: "", maxScore: "10", gradingGuide: "" };
const toIso = (value: string) => (value ? new Date(value).toISOString() : null);
const shortTime = (value: string | null) => value ? new Date(value).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";

interface Props {
  classId: string;
  assignments: ClassAssignmentView[];
  ai: { configured: boolean; grade: boolean; publish: boolean };
  saving: boolean;
  error: string;
  /** Tải lại và trả danh sách mới (link xem PDF chỉ sống một giờ). */
  reload: () => Promise<ClassAssignmentView[] | null>;
  upload: (file: File) => Promise<AssignmentFileView>;
  /** Lưu thay đổi; ném lỗi khi không lưu được. */
  mutate: (method: "POST" | "PATCH", body: Record<string, unknown>) => Promise<void>;
}

/** Tab Bài tập của giáo viên: bài phải chấm lên trước, mỗi bài một hàng. */
export default function TeacherAssignments({ classId, assignments, ai, saving, error, reload, upload, mutate }: Props) {
  const composing = useClassTabParam("bai") === "moi";
  const [dueFor, setDueFor] = useState<ClassAssignmentView | null>(null);
  const [due, setDue] = useState("");
  const groups = groupAssignments(assignments);
  const sections = [
    { key: "grading", label: "Cần chấm", items: groups.grading },
    { key: "open", label: "Đang nhận bài", items: groups.open },
    { key: "closed", label: "Đã khóa", items: groups.closed },
  ].filter((section) => section.items.length > 0);

  const openDue = (item: ClassAssignmentView) => { setDue(item.dueAt ? toLocalInput(Date.parse(item.dueAt)) : ""); setDueFor(item); };
  const toggle = (item: ClassAssignmentView) => void mutate("PATCH", { action: "toggle_assignment", assignmentId: item.id, acceptingSubmissions: !item.acceptingSubmissions }).catch(() => undefined);

  return (
    <section aria-labelledby="assignment-heading" className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="assignment-heading" className="font-display text-xl font-extrabold text-gray-900">Bài tập</h2>
        <button type="button" onClick={() => selectClassTab("assignments", "moi")} className="edu-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"><Plus size={17} aria-hidden="true" />Giao bài tập</button>
      </div>

      {error && !composing && !dueFor && <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700">{error}</p>}

      {assignments.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
          <ClipboardList className="mx-auto h-8 w-8 text-gray-400" aria-hidden="true" />
          <p className="mt-3 font-semibold text-gray-800">Lớp chưa có bài tập nào</p>
          <p className="mt-1 text-sm text-gray-600">Tải file PDF đề bài lên, học sinh chụp bài làm và nộp lại ở đây.</p>
        </div>
      )}

      {sections.map((section) => (
        <div key={section.key}>
          <h3 className="mb-2 text-sm font-bold text-gray-700">{section.label} <span className="font-semibold tabular-nums text-gray-500">({section.items.length})</span></h3>
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            {section.items.map((item) => (
              <AssignmentRow key={item.id} classId={classId} item={item} saving={saving} reload={reload} onDue={() => openDue(item)} onToggle={() => toggle(item)} />
            ))}
          </ul>
        </div>
      ))}

      {ai.configured && (
        <details className="group rounded-2xl border border-gray-200 bg-white">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
            <Sparkles size={18} aria-hidden="true" className="shrink-0 text-violet-600" />
            <span className="min-w-0 flex-1 text-sm font-semibold text-gray-900">AI chấm bài tập <span className="font-normal text-gray-600">· {!ai.grade ? "Đang tắt" : ai.publish ? "Chấm và công bố điểm luôn" : "Chấm nháp, chờ thầy cô duyệt"}</span></span>
            <ChevronDown size={17} aria-hidden="true" className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-1 border-t border-gray-100 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p id="ai-auto-grade-label" className="text-sm font-semibold text-gray-900">Chấm ngay khi học sinh nộp</p><p id="ai-auto-grade-hint" className="text-sm leading-6 text-gray-600">Tắt thì thầy cô chấm tay, hoặc bấm chấm AI cho từng bài ở màn chấm.</p></div>
              <Switch checked={ai.grade} disabled={saving} labelledBy="ai-auto-grade-label" describedBy="ai-auto-grade-hint" onToggle={() => void mutate("PATCH", { action: "set_ai_auto_grade", enabled: !ai.grade, publish: false }).catch(() => undefined)} />
            </div>
            {ai.grade && (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p id="ai-auto-publish-label" className="text-sm font-semibold text-gray-900">Công bố điểm luôn</p><p id="ai-auto-publish-hint" className="text-sm leading-6 text-gray-600">Học sinh nhận điểm qua app và email ngay khi AI chấm xong. Bài mờ hoặc AI không chắc vẫn chờ thầy cô.</p></div>
                <Switch checked={ai.publish} disabled={saving} labelledBy="ai-auto-publish-label" describedBy="ai-auto-publish-hint" onToggle={() => void mutate("PATCH", { action: "set_ai_auto_grade", enabled: true, publish: !ai.publish }).catch(() => undefined)} />
              </div>
            )}
          </div>
        </details>
      )}

      {composing && <Composer saving={saving} error={error} upload={upload} mutate={mutate} onClose={() => selectClassTab("assignments")} />}

      {dueFor && (
        <FormDialog
          title={dueFor.status === "open" ? "Đổi hạn nộp" : "Mở lại bài tập"} description={dueFor.title} size="sm"
          submitLabel={dueFor.status === "open" ? "Lưu hạn nộp" : "Mở lại"} busy={saving} error={error}
          onClose={() => setDueFor(null)}
          onSubmit={() => void mutate("PATCH", { action: "update_deadline", assignmentId: dueFor.id, dueAt: toIso(due) }).then(() => setDueFor(null)).catch(() => undefined)}
        >
          <DueField id="assignment-due-edit" value={due} onChange={setDue} />
        </FormDialog>
      )}
    </section>
  );
}

function AssignmentRow({ classId, item, saving, reload, onDue, onToggle }: { classId: string; item: ClassAssignmentView; saving: boolean; reload: Props["reload"]; onDue: () => void; onToggle: () => void }) {
  const now = useMinuteNow();
  const [open, setOpen] = useState(false);
  const submitted = item.submittedCount ?? 0;
  const total = item.totalStudents ?? 0;
  const waiting = ungraded(item);
  const left = item.dueAt && now ? Date.parse(item.dueAt) - now : null;
  const expired = left !== null && left < 0;
  const gradeHref = `/teacher/classes/${classId}/assignments/${item.id}`;
  const missing = item.missingStudents ?? [];

  // Mở tab ngay lúc bấm (trình duyệt mới cho), rồi lấy link còn hạn đưa vào.
  const showPaper = () => {
    const tab = window.open("about:blank", "_blank");
    if (!tab) return;
    tab.opener = null;
    void reload().then((rows) => {
      const url = rows?.find((row) => row.id === item.id)?.attachment?.downloadUrl;
      if (url) tab.location.replace(url);
      else tab.close();
    });
  };

  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 pl-4 pr-2 sm:flex-nowrap">
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <h4 className="line-clamp-2 text-[15px] font-bold leading-6 text-gray-900">{item.title}</h4>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-gray-600">
            {item.status === "open"
              ? item.dueAt ? <><span>Hạn {shortTime(item.dueAt)}</span>{left !== null && <span className={`font-semibold ${left < 86_400_000 ? "text-rose-700" : "text-emerald-700"}`}>còn {duration(left)}</span>}</> : <span>Không giới hạn thời gian nộp</span>
              : <span className="inline-flex items-center gap-1"><Lock size={13} aria-hidden="true" />{expired ? `Hết hạn ${shortTime(item.dueAt)}` : "Thầy cô đã khóa"}</span>}
          </p>
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl pr-2 text-left hover:bg-gray-50 sm:w-52 sm:flex-none sm:px-2">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold tabular-nums text-gray-800">{submitted}/{total} đã nộp</span>
            <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-200"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${total ? (submitted / total) * 100 : 0}%` }} /></span>
          </span>
          <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`} />
          <span className="sr-only">Xem ai đã nộp, ai chưa nộp</span>
        </button>
        {waiting > 0
          ? <Link href={gradeHref} className="edu-btn inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"><PenLine size={16} aria-hidden="true" />Chấm {waiting} bài</Link>
          : submitted > 0
            ? <Link href={gradeHref} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:border-brand-300 hover:text-brand-700"><CheckCircle2 size={16} aria-hidden="true" className="text-emerald-600" />Đã chấm hết</Link>
            : null}
        <ActionMenu label={`Thao tác khác với ${item.title}`} items={[
          ...(item.attachment ? [{ label: "Xem đề bài", icon: Eye, onSelect: showPaper }] : []),
          { label: "Mở màn chấm bài", icon: PenLine, href: gradeHref },
          { label: item.status === "open" ? "Đổi hạn nộp" : "Mở lại, đặt hạn mới", icon: CalendarClock, onSelect: onDue },
          // Hết hạn rồi thì chỉ đổi hạn mới mở lại được, bật công tắc không có tác dụng.
          ...(expired ? [] : [{ label: item.acceptingSubmissions ? "Khóa nhận bài" : "Mở nhận bài", icon: item.acceptingSubmissions ? Lock : LockOpen, onSelect: onToggle, disabled: saving }]),
        ]} />
      </div>
      {open && (
        <div className="grid gap-5 border-t border-gray-100 bg-gray-50 px-4 py-4 sm:grid-cols-2">
          {item.description && <p className="whitespace-pre-wrap text-sm leading-6 text-gray-700 sm:col-span-2">{item.description}</p>}
          <div>
            <p className="text-sm font-bold text-gray-800">Chưa nộp ({missing.length})</p>
            {missing.length === 0 ? <p className="mt-1 text-sm text-gray-600">Cả lớp đã nộp.</p> : <ul className="mt-1.5 flex flex-wrap gap-1.5">{missing.map((student) => <li key={student.studentId} className="rounded-lg bg-white px-2.5 py-1 text-sm text-gray-700 ring-1 ring-gray-200">{student.studentName}</li>)}</ul>}
          </div>
          <div>
            <p className="text-sm font-bold text-gray-800">Đã nộp ({submitted})</p>
            {submitted === 0 ? <p className="mt-1 text-sm text-gray-600">Chưa có em nào nộp.</p> : (
              <ul className="mt-1 divide-y divide-gray-200">
                {item.submissions?.map((submission) => (
                  <li key={submission.id}>
                    <Link href={`${gradeHref}?s=${encodeURIComponent(submission.studentId)}`} className="flex min-h-11 items-center justify-between gap-3 text-sm hover:text-brand-700">
                      <span className="min-w-0"><span className="block truncate font-semibold">{submission.studentName}</span>{submission.note && <span className="block truncate text-xs text-gray-600">{submission.note}</span>}</span>
                      <span className="shrink-0 text-right text-xs text-gray-600"><span className="block">{shortTime(submission.submittedAt)}</span><span className={`font-semibold ${submission.graded ? "text-emerald-700" : "text-amber-800"}`}>{submission.graded ? `${String(submission.score ?? "").replace(".", ",")} điểm` : submission.hasAiDraft ? "AI đã chấm nháp" : "Chờ chấm"}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** Biểu mẫu giao bài: chọn file trước, tên tự điền theo file, phần chấm để sau. */
function Composer({ saving, error, upload, mutate, onClose }: { saving: boolean; error: string; upload: Props["upload"]; mutate: Props["mutate"]; onClose: () => void }) {
  const [draft, setDraft] = useState(EMPTY);
  const [file, setFile] = useState<AssignmentFileView | null>(null);
  const [uploading, setUploading] = useState("");
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  const [dragging, setDragging] = useState(false);

  const pick = async (chosen: File | null | undefined) => {
    if (!chosen || uploading) return;
    if (!/\.pdf$/i.test(chosen.name)) { setProblem("Đề bài phải là file PDF. File Word thì bấm Lưu thành PDF trước nhé."); return; }
    if (chosen.size > MAX_PDF) { setProblem("File phải nhỏ hơn 25 MB."); return; }
    setProblem("");
    setUploading(chosen.name);
    try {
      const stored = await upload(chosen);
      setFile(stored);
      setDraft((current) => current.title ? current : { ...current, title: chosen.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim().slice(0, 160) });
    } catch (uploadError) {
      setProblem(uploadError instanceof Error ? uploadError.message : "Chưa tải lên được. Kiểm tra mạng rồi thử lại.");
    } finally {
      setUploading("");
    }
  };

  const submit = async () => {
    const maxScore = Number(draft.maxScore.replace(",", "."));
    if (!file) { setProblem("Chưa có file đề bài."); return; }
    if (!draft.title.trim()) { setProblem("Đặt tên cho bài tập."); return; }
    if (!Number.isFinite(maxScore) || maxScore < 0.25 || maxScore > 100) { setProblem("Điểm tối đa từ 0,25 đến 100."); return; }
    setProblem("");
    setSent(true);
    try {
      await mutate("POST", { action: "create_assignment", ...draft, maxScore, dueAt: toIso(draft.dueAt), attachment: file });
      onClose();
    } catch { /* lỗi hiện ngay trên nút Giao bài, chữ đã gõ vẫn còn */ }
  };

  return (
    <FormDialog title="Giao bài tập" size="lg" submitLabel="Giao cho lớp" busyLabel="Đang giao…" busy={saving} disabled={Boolean(uploading)} error={problem || (sent && !saving ? error : "")} onClose={onClose} onSubmit={() => void submit()}>
      <div>
        <p className="mb-1.5 text-sm font-semibold text-gray-700">Đề bài (PDF)</p>
        <label
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); void pick(event.dataTransfer.files?.[0]); }}
          className={`relative flex min-h-24 items-center gap-4 rounded-2xl border-2 border-dashed px-4 py-3 transition focus-within:ring-4 focus-within:ring-brand-500/20 ${uploading ? "cursor-wait border-gray-300 bg-gray-50" : file ? "cursor-pointer border-emerald-300 bg-emerald-50/60" : dragging ? "border-brand-500 bg-brand-50" : "cursor-pointer border-gray-300 bg-gray-50 hover:border-brand-400"}`}
        >
          <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${file && !uploading ? "bg-emerald-600 text-white" : "bg-white text-brand-700 ring-1 ring-gray-200"}`}>{uploading ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : file ? <CheckCircle2 size={21} aria-hidden="true" /> : <FileUp size={21} aria-hidden="true" />}</span>
          <span className="min-w-0">
            <span className="block break-words text-sm font-semibold text-gray-900">{uploading ? `Đang tải ${uploading}…` : file ? file.name : "Kéo file vào đây hoặc bấm để chọn"}</span>
            <span className="mt-0.5 block text-sm text-gray-600">{file && !uploading ? "Bấm để đổi file khác" : "Tối đa 25 MB. Học sinh đọc đề ngay trên web."}</span>
          </span>
          <input type="file" accept=".pdf,application/pdf" data-autofocus disabled={Boolean(uploading)} className="sr-only" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
      </div>
      <Field label="Tên bài tập" htmlFor="assignment-title">
        <input id="assignment-title" required maxLength={160} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="Ví dụ: Bài tập về nhà số 3" className={`${inputClass} h-12 text-base`} />
      </Field>
      <DueField id="assignment-due" value={draft.dueAt} onChange={(dueAt) => setDraft({ ...draft, dueAt })} />
      <Field label="Dặn dò học sinh" optional htmlFor="assignment-description">
        <textarea id="assignment-description" rows={2} maxLength={3000} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Ví dụ: Làm câu 1 đến câu 5, chụp rõ từng trang." className={`${inputClass} resize-y py-2.5 leading-6`} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <Field label="Điểm tối đa" htmlFor="assignment-max">
          <input id="assignment-max" required inputMode="decimal" value={draft.maxScore} onChange={(event) => setDraft({ ...draft, maxScore: event.target.value })} className={`${inputClass} h-11`} />
        </Field>
        <Field label="Đáp án, hướng dẫn chấm" optional htmlFor="assignment-guide" hint="Học sinh không thấy phần này. AI chấm theo đây nên ghi càng rõ càng đúng.">
          <textarea id="assignment-guide" rows={3} maxLength={6000} value={draft.gradingGuide} onChange={(event) => setDraft({ ...draft, gradingGuide: event.target.value })} placeholder="Câu 1 (4đ): tính đúng đạo hàm 2đ, lập bảng biến thiên 2đ…" className={`${inputClass} resize-y py-2.5 leading-6`} />
        </Field>
      </div>
    </FormDialog>
  );
}
