"use client";

import ExamDialog from "@/components/ExamDialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, FileText, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { ESSAY_MAX_FILES } from "@/utils/examStructure";
import { prepareFile } from "@/utils/prepareUpload";
import type { EssayFileView, EssayUploadState } from "@/utils/essayTypes";

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf";

const ERROR_MESSAGES: Record<string, string> = {
  UPLOAD_CLOSED: "Đã hết thời gian nộp bài tự luận.",
  TOO_MANY_FILES: `Tối đa ${ESSAY_MAX_FILES} trang.`,
  FILE_TYPE_UNSUPPORTED: "Chỉ nhận ảnh (JPG, PNG, WebP, HEIC) hoặc PDF.",
  FILE_SIZE_INVALID: "File quá lớn: ảnh tối đa 8 MB, PDF tối đa 20 MB.",
  R2_NOT_READY: "Kho lưu trữ chưa sẵn sàng, hãy báo giáo viên.",
};

export default function EssayUploadPanel({
  submissionId,
  getToken,
  locked = false,
  onFilesChange,
  onFilePicker,
  onStateLoaded,
}: {
  submissionId: string | null;
  getToken: () => Promise<string>;
  /** Hết giờ hoặc đã bấm Hoàn tất: chỉ xem, không sửa. */
  locked?: boolean;
  onFilesChange?: (count: number) => void;
  /** Sắp mở máy ảnh hoặc thư viện ảnh. */
  onFilePicker?: () => void;
  onStateLoaded?: (state: EssayUploadState) => void;
}) {
  const [files, setFiles] = useState<EssayFileView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const pickerRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const onFilesChangeRef = useRef(onFilesChange);
  const onStateLoadedRef = useRef(onStateLoaded);
  useEffect(() => { onFilesChangeRef.current = onFilesChange; onStateLoadedRef.current = onStateLoaded; });

  const updateFiles = useCallback((next: EssayFileView[]) => {
    setFiles(next);
    onFilesChangeRef.current?.(next.length);
  }, []);

  const call = useCallback(async (body: Record<string, unknown>) => {
    if (!submissionId) throw new Error("NO_SUBMISSION");
    const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/essay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null) as { files?: EssayFileView[]; key?: string; uploadUrl?: string; error?: string } | null;
    if (!response.ok) throw new Error(payload?.error ?? "REQUEST_FAILED");
    return payload ?? {};
  }, [getToken, submissionId]);

  useEffect(() => {
    if (!submissionId) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/essay`, {
          headers: { Authorization: `Bearer ${await getToken()}` },
          cache: "no-store",
        });
        const payload = await response.json().catch(() => null) as EssayUploadState | null;
        if (!cancelled && response.ok && payload) {
          updateFiles(payload.files);
          onStateLoadedRef.current?.(payload);
        }
      } catch (loadError) {
        console.warn("Không tải được bài tự luận:", loadError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [getToken, submissionId, updateFiles]);

  const [removing, setRemoving] = useState<{ key: string; page: number } | null>(null);
  const [zoomed, setZoomed] = useState<{ url: string; page: number } | null>(null);

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length || locked) return;
    setError("");
    const selected = Array.from(list).slice(0, Math.max(0, ESSAY_MAX_FILES - files.length));
    let latest = files;
    for (const [index, file] of selected.entries()) {
      setBusy(`Đang tải trang ${index + 1}/${selected.length}…`);
      try {
        const prepared = await prepareFile(file);
        const signed = await call({ action: "presign", contentType: prepared.contentType, size: prepared.blob.size });
        if (!signed.uploadUrl || !signed.key) throw new Error("REQUEST_FAILED");
        const put = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": prepared.contentType }, body: prepared.blob });
        if (!put.ok) throw new Error("PUT_FAILED");
        const attached = await call({ action: "attach", key: signed.key, width: prepared.width, height: prepared.height, name: prepared.name });
        latest = attached.files ?? latest;
        updateFiles(latest);
      } catch (uploadError) {
        const code = uploadError instanceof Error ? uploadError.message : "";
        setError(ERROR_MESSAGES[code] ?? `Không tải được "${file.name}". Kiểm tra mạng rồi thử lại.`);
        if (code === "UPLOAD_CLOSED") break;
      }
    }
    setBusy(null);
  };

  const remove = async (key: string) => {
    setBusy("Đang xóa…");
    setError("");
    try {
      const result = await call({ action: "remove", key });
      updateFiles(result.files ?? files.filter((file) => file.key !== key));
    } catch (removeError) {
      setError(ERROR_MESSAGES[removeError instanceof Error ? removeError.message : ""] ?? "Không xóa được trang này.");
    } finally {
      setBusy(null);
    }
  };

  const move = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    [next[index], next[target]] = [next[target], next[index]];
    updateFiles(next);
    try {
      await call({ action: "reorder", keys: next.map((file) => file.key) });
    } catch {
      updateFiles(files);
      setError("Không đổi được thứ tự trang.");
    }
  };

  if (!submissionId) return null;

  return (
    <section aria-label="Nộp bài làm tự luận" className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-gray-900">Bài làm tự luận</p>
          <p className="mt-0.5 text-xs leading-5 text-gray-600">Một khung chung cho cả Phần IV. Chụp lần lượt từng trang giấy, đúng thứ tự.</p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-violet-700 ring-1 ring-violet-200">{files.length}/{ESSAY_MAX_FILES} trang</span>
      </div>

      {!locked && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { onFilePicker?.(); cameraRef.current?.click(); }} disabled={Boolean(busy)} className="edu-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-white disabled:opacity-60">
            <Camera size={18} aria-hidden="true" />Chụp ảnh
          </button>
          <button type="button" onClick={() => { onFilePicker?.(); pickerRef.current?.click(); }} disabled={Boolean(busy)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-3 text-sm font-semibold text-violet-700 transition hover:border-violet-300 disabled:opacity-60">
            <ImagePlus size={18} aria-hidden="true" />Chọn ảnh/PDF
          </button>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={(event) => { void handleFiles(event.target.files); event.target.value = ""; }} />
          <input ref={pickerRef} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} onChange={(event) => { void handleFiles(event.target.files); event.target.value = ""; }} />
        </div>
      )}

      {(busy || loading) && (
        <p role="status" className="mt-3 flex items-center gap-2 text-xs font-semibold text-violet-700"><Loader2 size={14} className="animate-spin" aria-hidden="true" />{busy ?? "Đang tải bài đã nộp…"}</p>
      )}
      {error && (
        <p role="alert" className="mt-3 flex items-start gap-1.5 text-xs font-semibold text-rose-700"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</p>
      )}

      {files.length > 0 ? (
        <ol className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {files.map((file, index) => (
            <li key={file.key} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <div className="relative aspect-[3/4] bg-gray-50">
                {file.kind === "image" ? (
                  <button type="button" onClick={() => setZoomed({ url: file.url, page: index + 1 })} aria-label={`Xem lớn trang ${index + 1}`} className="block h-full w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={file.url} alt={`Trang ${index + 1}`} className="h-full w-full object-contain" loading="lazy" />
                  </button>
                ) : (
                  <a href={file.url} target="_blank" rel="noreferrer" className="flex h-full flex-col items-center justify-center gap-2 text-gray-500">
                    <FileText size={32} aria-hidden="true" /><span className="max-w-full truncate px-2 text-xs">{file.name ?? "PDF"}</span>
                  </a>
                )}
                <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-gray-900/75 px-1.5 py-0.5 text-[11px] font-bold text-white">{index + 1}</span>
              </div>
              {!locked && (
                <div className="flex items-center justify-between border-t border-gray-100 px-0.5 py-0.5">
                  <button type="button" onClick={() => void move(index, -1)} disabled={index === 0 || Boolean(busy)} aria-label={`Đưa trang ${index + 1} lên trước`} className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30"><ArrowLeft size={16} aria-hidden="true" /></button>
                  <button type="button" onClick={() => setRemoving({ key: file.key, page: index + 1 })} disabled={Boolean(busy)} aria-label={`Xóa trang ${index + 1}`} className="flex h-11 w-11 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30"><Trash2 size={16} aria-hidden="true" /></button>
                  <button type="button" onClick={() => void move(index, 1)} disabled={index === files.length - 1 || Boolean(busy)} aria-label={`Đưa trang ${index + 1} ra sau`} className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30"><ArrowRight size={16} aria-hidden="true" /></button>
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : !loading && (
        <p className="mt-3 rounded-xl border border-dashed border-violet-200 bg-white px-3 py-5 text-center text-sm text-gray-700">Chưa có trang nào. {locked ? "" : onStateLoaded ? "Bấm Chụp ảnh để thêm trang đầu tiên." : "Em nộp ảnh ngay bây giờ, hoặc bấm Nộp bài rồi có thêm 5 phút để chụp."}</p>
      )}
      {removing && (
        <ExamDialog labelledBy="remove-page-title" onEscape={() => setRemoving(null)}>
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
            <h2 id="remove-page-title" className="font-display text-xl font-extrabold text-gray-900">Xóa trang {removing.page}?</h2>
            <p className="mt-2 text-base leading-7 text-gray-700">Muốn nộp lại trang này em phải chụp lại.</p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => { setRemoving(null); void remove(removing.key); }} className="min-h-12 flex-1 rounded-2xl border border-rose-300 text-sm font-semibold text-rose-800">Xóa trang</button>
              <button type="button" data-autofocus onClick={() => setRemoving(null)} className="edu-btn min-h-12 flex-1 rounded-2xl text-sm font-semibold text-white">Giữ lại</button>
            </div>
          </div>
        </ExamDialog>
      )}
      {zoomed && (
        <ExamDialog labelledBy="zoom-page-title" onEscape={() => setZoomed(null)}>
          <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between pl-4 pr-1.5"><h2 id="zoom-page-title" className="text-base font-bold text-gray-900">Trang {zoomed.page}</h2><button type="button" data-autofocus onClick={() => setZoomed(null)} className="min-h-12 px-4 text-sm font-semibold text-indigo-700">Đóng</button></div>
            {/* Rộng hơn khung trên điện thoại để đọc được nét chữ; kéo để xem hết. */}
            <div className="min-h-0 flex-1 overflow-auto bg-gray-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={zoomed.url} alt={`Trang ${zoomed.page}`} className="w-[160%] max-w-none sm:w-full" />
            </div>
          </div>
        </ExamDialog>
      )}
    </section>
  );
}
