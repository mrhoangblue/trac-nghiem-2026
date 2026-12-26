"use client";

import { FileUp, Link2, Loader2, CheckCircle2 } from "lucide-react";
import FormDialog from "@/components/FormDialog";
import { Field, Toggle, inputClass } from "@/components/exam-editor/EditorKit";
import type { ClassResourceSource, ClassResourceType } from "@/utils/classroomTypes";

export interface CourseDraft {
  id?: string;
  title: string;
  description: string;
  coverImageUrl: string;
  coverImageKey: string;
  published: boolean;
}

export interface LessonDraft {
  courseId: string;
  lessonId?: string;
  title: string;
  description: string;
}

export interface ResourceDraft {
  courseId: string;
  lessonId: string;
  resourceId?: string;
  title: string;
  description: string;
  type: ClassResourceType;
  url: string;
  source: ClassResourceSource;
  storageKey: string;
  fileName: string;
  contentType: string;
  size: number;
  examId: string;
  passScore: string;
  /** Rỗng: dùng mặc định theo loại tài nguyên. */
  minSeconds: string;
}

interface FormProps<T> {
  draft: T;
  onChange: (draft: T) => void;
  onSave: () => void;
  onClose: () => void;
  saving: boolean;
  error: string | null;
}

const areaClass = `${inputClass} resize-y py-2.5 leading-6`;
const NO_FILE = { url: "", storageKey: "", fileName: "", contentType: "", size: 0 };

export function CourseForm({ draft, onChange, onSave, onClose, saving, error, uploading, onCover }: FormProps<CourseDraft> & { uploading: boolean; onCover: (file: File | null) => void }) {
  const hasCover = /^https?:\/\//i.test(draft.coverImageUrl);
  return (
    <FormDialog title={draft.id ? "Sửa khóa học" : "Khóa học mới"} submitLabel={draft.id ? "Lưu" : "Tạo khóa học"} busy={saving} disabled={uploading || !draft.title.trim()} error={error} onClose={onClose} onSubmit={onSave}>
      <Field label="Tên khóa học" htmlFor="course-title">
        <input id="course-title" data-autofocus required maxLength={120} value={draft.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} placeholder="Ví dụ: Chương I. Hàm số" className={`${inputClass} h-12 text-base`} />
      </Field>
      <Field label="Mô tả" optional htmlFor="course-description">
        <textarea id="course-description" rows={2} maxLength={1000} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} className={areaClass} />
      </Field>
      <Toggle checked={draft.published} onChange={(published) => onChange({ ...draft, published })} label="Cho học sinh thấy" description={draft.published ? "Học sinh trong lớp thấy khóa học ngay khi lưu." : "Bản nháp: chỉ thầy cô thấy, soạn xong bật lên sau."} />
      <Field label="Ảnh bìa" optional htmlFor="course-cover" hint="PNG, JPG hoặc WebP, tối đa 8 MB. Để trống sẽ dùng nền có sẵn.">
        <div className="flex flex-col gap-3 sm:flex-row">
          {hasCover && <span role="img" aria-label="Xem trước ảnh bìa" className="aspect-video w-full shrink-0 rounded-xl bg-gray-100 bg-cover bg-center sm:w-40" style={{ backgroundImage: `url(${JSON.stringify(draft.coverImageUrl)})` }} />}
          <div className="min-w-0 flex-1 space-y-2">
            <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:border-brand-300 focus-within:ring-4 focus-within:ring-brand-500/20">
              {uploading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <FileUp size={16} aria-hidden="true" />}{uploading ? "Đang tải ảnh…" : "Chọn ảnh từ máy"}
              <input type="file" accept=".png,.jpg,.jpeg,.webp" disabled={uploading} className="sr-only" onChange={(event) => { onCover(event.target.files?.[0] ?? null); event.target.value = ""; }} />
            </label>
            <input id="course-cover" type="url" maxLength={2000} value={draft.coverImageUrl} onChange={(event) => onChange({ ...draft, coverImageUrl: event.target.value, coverImageKey: "" })} placeholder="hoặc dán liên kết ảnh https://…" className={`${inputClass} h-11`} />
          </div>
        </div>
      </Field>
    </FormDialog>
  );
}

export function LessonForm({ draft, onChange, onSave, onClose, saving, error }: FormProps<LessonDraft>) {
  return (
    <FormDialog title={draft.lessonId ? "Sửa bài học" : "Bài học mới"} submitLabel={draft.lessonId ? "Lưu" : "Thêm bài học"} busy={saving} disabled={!draft.title.trim()} error={error} onClose={onClose} onSubmit={onSave}>
      <Field label="Tên bài học" htmlFor="lesson-title">
        <input id="lesson-title" data-autofocus required maxLength={160} value={draft.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} placeholder="Ví dụ: Bài 1. Tính đơn điệu của hàm số" className={`${inputClass} h-12 text-base`} />
      </Field>
      <Field label="Mô tả" optional htmlFor="lesson-description">
        <textarea id="lesson-description" rows={3} maxLength={1000} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} placeholder="Mục tiêu hoặc dặn dò trước khi học" className={areaClass} />
      </Field>
    </FormDialog>
  );
}

const TYPES: Array<{ value: ClassResourceType; label: string }> = [
  { value: "pdf", label: "Tài liệu" },
  { value: "video", label: "Video" },
  { value: "slides", label: "Slide" },
  { value: "exam", label: "Bài kiểm tra" },
];

export function ResourceForm({ draft, onChange, onSave, onClose, saving, error, uploading, onFile, examOptions, createExamHref }: FormProps<ResourceDraft> & {
  uploading: boolean;
  onFile: (file: File | null) => void;
  examOptions: Array<{ id: string; title: string }>;
  createExamHref: string;
}) {
  const isExam = draft.type === "exam";
  const isVideo = draft.type === "video";
  const upload = draft.source === "upload" && !isVideo;
  const ready = isExam ? Boolean(draft.examId) : Boolean(draft.url.trim()) && (draft.source !== "upload" || Boolean(draft.storageKey));
  const pickType = (type: ClassResourceType) => {
    if (type === draft.type) return;
    // Video và bài kiểm tra không dùng file đã tải lên.
    if (type === "exam") onChange({ ...draft, type, source: "link", ...NO_FILE });
    else if (type === "video") onChange({ ...draft, type, source: "link", ...NO_FILE, url: draft.source === "link" && !isExam ? draft.url : "" });
    else onChange({ ...draft, type, ...(isExam ? { examId: "", url: "" } : {}), ...((isExam || isVideo) && !draft.url ? { source: "upload" as const } : {}) });
  };
  const segment = (active: boolean) => `inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold transition ${active ? "bg-white text-brand-800 shadow-sm" : "text-gray-600 hover:text-gray-900"}`;
  return (
    <FormDialog title={draft.resourceId ? "Sửa nội dung" : "Thêm nội dung"} size="lg" submitLabel={draft.resourceId ? "Lưu" : "Thêm vào bài học"} busy={saving} disabled={uploading || !ready || !draft.title.trim()} error={error} onClose={onClose} onSubmit={onSave}>
      <div role="radiogroup" aria-label="Loại nội dung" className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 sm:grid-cols-4">
        {TYPES.map((type) => <button key={type.value} type="button" role="radio" aria-checked={draft.type === type.value} onClick={() => pickType(type.value)} className={segment(draft.type === type.value)}>{type.label}</button>)}
      </div>

      {isExam ? (
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Field label="Đề đã giao cho lớp" htmlFor="resource-exam">
            <select id="resource-exam" required value={draft.examId} onChange={(event) => {
              const exam = examOptions.find((item) => item.id === event.target.value);
              onChange({ ...draft, examId: event.target.value, url: event.target.value ? `/quiz/${event.target.value}` : "", title: draft.title || exam?.title || "" });
            }} className={`${inputClass} h-11`}>
              <option value="">Chọn đề…</option>
              {examOptions.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
            </select>
            {examOptions.length === 0 && <p className="mt-1.5 text-sm text-gray-600">Lớp chưa có đề nào. <a href={createExamHref} className="font-semibold text-brand-700 underline">Tạo đề cho lớp</a></p>}
          </Field>
          <Field label="Điểm cần đạt" htmlFor="resource-pass" hint="Thang 10. Đạt mới mở mục sau.">
            <input id="resource-pass" inputMode="decimal" required value={draft.passScore} onChange={(event) => onChange({ ...draft, passScore: event.target.value })} className={`${inputClass} h-11`} />
          </Field>
        </div>
      ) : (
        <div className="space-y-3">
          {!isVideo && (
            <div role="radiogroup" aria-label="Lấy từ đâu" className="flex gap-1 rounded-xl bg-gray-100 p-1 sm:max-w-sm">
              <button type="button" role="radio" aria-checked={upload} onClick={() => { if (!upload) onChange({ ...draft, source: "upload", ...NO_FILE }); }} className={segment(upload)}><FileUp size={16} aria-hidden="true" />Tải file</button>
              <button type="button" role="radio" aria-checked={!upload} onClick={() => { if (upload) onChange({ ...draft, source: "link", ...NO_FILE }); }} className={segment(!upload)}><Link2 size={16} aria-hidden="true" />Dán liên kết</button>
            </div>
          )}
          {upload ? (
            <label
              onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!uploading) onFile(event.dataTransfer.files?.[0] ?? null); }}
              className={`relative flex min-h-24 items-center gap-4 rounded-2xl border-2 border-dashed px-4 py-3 focus-within:ring-4 focus-within:ring-brand-500/20 ${uploading ? "cursor-wait border-gray-300 bg-gray-50" : draft.storageKey ? "cursor-pointer border-emerald-300 bg-emerald-50/60" : "cursor-pointer border-gray-300 bg-gray-50 hover:border-brand-400"}`}
            >
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${draft.storageKey && !uploading ? "bg-emerald-600 text-white" : "bg-white text-brand-700 ring-1 ring-gray-200"}`}>{uploading ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : draft.storageKey ? <CheckCircle2 size={21} aria-hidden="true" /> : <FileUp size={21} aria-hidden="true" />}</span>
              <span className="min-w-0"><span className="block break-words text-sm font-semibold text-gray-900">{uploading ? "Đang tải lên…" : draft.fileName || "Kéo file vào đây hoặc bấm để chọn"}</span><span className="mt-0.5 block text-sm text-gray-600">{draft.storageKey && !uploading ? "Bấm để đổi file khác" : draft.type === "slides" ? "PowerPoint hoặc PDF, tối đa 100 MB" : "PDF, Word hoặc ảnh, tối đa 100 MB"}</span></span>
              <input type="file" accept={draft.type === "slides" ? ".ppt,.pptx,.pdf" : ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.svg"} disabled={uploading} className="sr-only" onChange={(event) => { onFile(event.target.files?.[0] ?? null); event.target.value = ""; }} />
            </label>
          ) : (
            <Field label={isVideo ? "Liên kết video" : "Liên kết tài liệu"} htmlFor="resource-url" hint={isVideo ? "YouTube, Vimeo hoặc Google Drive." : "Google Drive, Google Slides… Nhớ bật quyền “Ai có liên kết đều xem được”."}>
              <input id="resource-url" type="url" required value={draft.url} onChange={(event) => onChange({ ...draft, url: event.target.value })} placeholder={isVideo ? "https://youtube.com/watch?v=…" : "https://drive.google.com/…"} className={`${inputClass} h-11`} />
            </Field>
          )}
        </div>
      )}

      <Field label="Tên hiện cho học sinh" htmlFor="resource-title">
        <input id="resource-title" required maxLength={160} value={draft.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} placeholder={isExam ? "Ví dụ: Kiểm tra nhanh 15 phút" : "Ví dụ: Lý thuyết và ví dụ mẫu"} className={`${inputClass} h-11`} />
      </Field>
      <div className={isExam ? "" : "grid gap-5 sm:grid-cols-[minmax(0,1fr)_12rem]"}>
        <Field label="Mô tả" optional htmlFor="resource-description">
          <textarea id="resource-description" rows={2} maxLength={1000} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} className={areaClass} />
        </Field>
        {!isExam && (
          <Field label="Xem ít nhất (giây)" htmlFor="resource-seconds" hint="Đủ giờ mới qua mục sau. Đặt 0 để bỏ.">
            <input id="resource-seconds" inputMode="numeric" value={draft.minSeconds} onChange={(event) => onChange({ ...draft, minSeconds: event.target.value.replace(/\D/g, "") })} placeholder={isVideo ? "60" : "30"} className={`${inputClass} h-11`} />
          </Field>
        )}
      </div>
    </FormDialog>
  );
}
