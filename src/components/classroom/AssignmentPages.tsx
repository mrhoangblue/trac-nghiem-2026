"use client";

import { useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, FileText, ImagePlus, Loader2, Trash2 } from "lucide-react";
import type { AssignmentFileView } from "@/utils/classroomTypes";
import { prepareFile } from "@/utils/prepareUpload";
import { appendPages, movePage } from "@/utils/uploadPages";

const MAX_PAGES = 10;

export interface AssignmentPage extends AssignmentFileView {
  /** Ảnh xem trước nằm trên máy em, không gửi lên máy chủ. Nơi giữ danh sách trang lo giải phóng. */
  preview?: string;
}

/** Chụp hoặc chọn từng trang bài làm, xem lại, xóa, đổi thứ tự rồi mới nộp. */
export default function AssignmentPages({ pages, disabled, preferCamera = true, upload, onChange, onBusyChange }: {
  pages: AssignmentPage[];
  disabled: boolean;
  /** Máy tính thường không chụp được: đưa "Chọn ảnh/PDF" lên làm nút chính. */
  preferCamera?: boolean;
  upload: (file: File) => Promise<AssignmentFileView>;
  onChange: (update: (pages: AssignmentPage[]) => AssignmentPage[]) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  const add = async (list: File[]) => {
    if (!list.length) return;
    const room = MAX_PAGES - pages.length;
    const failed = list.length > room ? [`Chỉ nộp được tối đa ${MAX_PAGES} trang, các trang sau chưa được thêm.`] : [];
    const selected = list.slice(0, room);
    setErrors([]);
    onBusyChange(true);
    for (const [index, file] of selected.entries()) {
      setBusy(`Đang tải trang ${index + 1}/${selected.length}…`);
      let prepared;
      try {
        prepared = await prepareFile(file);
      } catch {
        failed.push(`Không mở được “${file.name}”. Em chụp lại hoặc chọn ảnh JPG, PNG hay file PDF.`);
        continue;
      }
      try {
        const name = prepared.contentType === "image/jpeg" ? `${file.name.replace(/\.[^.]*$/, "").slice(0, 200) || "bai-lam"}.jpg` : file.name;
        const stored = await upload(new File([prepared.blob], name, { type: prepared.contentType }));
        const preview = prepared.contentType === "image/jpeg" ? URL.createObjectURL(prepared.blob) : undefined;
        onChange((current) => appendPages(current, [{ ...stored, preview }], MAX_PAGES));
      } catch (uploadError) {
        failed.push(`“${file.name}”: ${uploadError instanceof Error ? uploadError.message : "Chưa tải lên được."}`);
      }
    }
    setErrors(failed);
    setBusy("");
    onBusyChange(false);
  };

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(event.target.files ?? []);
    event.target.value = "";
    void add(list);
  };
  const locked = disabled || Boolean(busy) || pages.length >= MAX_PAGES;
  const choice = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
  const primary = "bg-brand-700 text-white hover:bg-brand-800";
  const secondary = "border border-brand-200 bg-white text-brand-800 hover:bg-brand-50";
  const tool = "flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 disabled:opacity-30";

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={locked} onClick={() => cameraRef.current?.click()} className={`${choice} ${preferCamera && !pages.length ? primary : secondary}`}><Camera size={18} aria-hidden="true" />{pages.length ? "Chụp thêm" : "Chụp ảnh"}</button>
        <button type="button" disabled={locked} onClick={() => pickerRef.current?.click()} className={`${choice} ${!preferCamera && !pages.length ? `${primary} order-first` : secondary}`}><ImagePlus size={18} aria-hidden="true" />Chọn ảnh/PDF</button>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Chụp ảnh bài làm" onChange={pick} />
        <input ref={pickerRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" className="sr-only" tabIndex={-1} aria-label="Chọn ảnh hoặc PDF bài làm" onChange={pick} />
      </div>
      <p role="status" className="mt-2 flex items-center gap-2 text-sm text-gray-600">
        {busy ? <><Loader2 size={15} className="motion-safe:animate-spin" aria-hidden="true" />{busy}</> : pages.length ? `${pages.length} trang sẽ nộp, đúng thứ tự dưới đây.` : `Chụp lần lượt từng trang, tối đa ${MAX_PAGES} trang.`}
      </p>
      {errors.length > 0 && <div role="alert" className="mt-2 space-y-1 rounded-xl border border-danger-200 bg-danger-50 px-3 py-2 text-sm font-semibold text-danger-700">{errors.map((message) => <p key={message} className="flex items-start gap-1.5"><AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{message}</span></p>)}</div>}
      {pages.length > 0 && (
        <ol className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {pages.map((page, index) => (
            <li key={page.key} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <div className="relative aspect-[3/4] bg-gray-50">
                {page.preview
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={page.preview} alt={`Trang ${index + 1}`} className="h-full w-full object-contain" />
                  : <span className="flex h-full flex-col items-center justify-center gap-2 text-gray-600"><FileText size={32} aria-hidden="true" /><span className="max-w-full truncate px-2 text-xs">{page.name}</span></span>}
                <span className="absolute left-1.5 top-1.5 rounded-md bg-gray-900/75 px-1.5 py-0.5 text-xs font-bold text-white">{index + 1}</span>
              </div>
              <div className="flex items-center justify-between border-t border-gray-100">
                <button type="button" disabled={Boolean(busy) || index === 0} aria-label={`Đưa trang ${index + 1} lên trước`} onClick={() => onChange((current) => movePage(current, index, -1))} className={tool}><ArrowLeft size={17} aria-hidden="true" /></button>
                <button type="button" disabled={Boolean(busy)} aria-label={`Xóa trang ${index + 1}`} onClick={() => onChange((current) => current.filter((item) => item.key !== page.key))} className={`${tool} text-rose-600`}><Trash2 size={17} aria-hidden="true" /></button>
                <button type="button" disabled={Boolean(busy) || index === pages.length - 1} aria-label={`Đưa trang ${index + 1} ra sau`} onClick={() => onChange((current) => movePage(current, index, 1))} className={tool}><ArrowRight size={17} aria-hidden="true" /></button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
