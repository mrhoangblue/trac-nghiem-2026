"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import CourseReturnBar from "@/components/classroom/CourseReturnBar";
import { CheckCircle2, Clock3, Hourglass, Loader2, Lock } from "lucide-react";
import ExamDialog from "@/components/ExamDialog";
import EssayUploadPanel from "@/components/essay/EssayUploadPanel";
import { useEssayUploads } from "@/lib/essayUploads";
import { pendingUploadText } from "@/utils/uploadQueue";
import type { EssayUploadState } from "@/utils/essayTypes";
import { essayFinalizeQuestion } from "@/utils/examProgress";

/** Máy chủ nhận ảnh trễ tối đa 90 giây sau hạn; hoàn tất sau mốc đó để không bỏ sót trang. */
const AUTO_FINALIZE_DELAY_MS = 95_000;

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Sau khi nộp Phần I–III của đề tự luận: khóa phần trắc nghiệm, đếm ngược thời
 * gian bổ sung để chụp/tải bài làm, rồi báo "chờ giáo viên chấm". Học sinh
 * không thấy điểm hay đáp án cho tới khi chấm xong.
 */
export default function EssayUploadStage({
  title,
  submissionId,
  deadlineMillis,
  getToken,
  essayOnly = false,
  essayCount,
}: {
  title: string;
  submissionId: string;
  deadlineMillis: number | null;
  getToken: () => Promise<string>;
  /** Đề chỉ có tự luận: không có phần trắc nghiệm nào để khóa. */
  essayOnly?: boolean;
  essayCount: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [finalized, setFinalized] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [finalizeFailed, setFinalizeFailed] = useState(false);
  const { files, uploading, failed } = useEssayUploads(submissionId);
  const unsent = pendingUploadText(uploading, failed.length);
  const [autoGrade, setAutoGrade] = useState(false);
  const [graded, setGraded] = useState(false);
  const remaining = deadlineMillis === null ? 0 : deadlineMillis - now;
  const open = !finalized && remaining > 0;

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  const post = useCallback(async () => fetch(`/api/submissions/${encodeURIComponent(submissionId)}/essay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` },
    body: JSON.stringify({ action: "finalize" }),
  }), [getToken, submissionId]);

  // Hết giờ mà chưa bấm "Hoàn tất": đợi ảnh đang tải dở vào hết rồi hoàn tất thay học sinh.
  useEffect(() => {
    if (open || finalized || deadlineMillis === null) return;
    const timer = window.setTimeout(() => { void post().then((response) => { if (response.ok) setFinalized(true); }).catch(() => undefined); },
      Math.max(0, deadlineMillis + AUTO_FINALIZE_DELAY_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [open, finalized, deadlineMillis, post]);

  // Đề AI chấm ngay: hỏi kết quả khoảng 4 phút rồi thôi, sau đó đã có thông báo và email.
  useEffect(() => {
    if (open || !autoGrade || graded) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      tries += 1;
      if (tries > 30) { window.clearInterval(timer); return; }
      void (async () => {
        const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/essay`, { headers: { Authorization: `Bearer ${await getToken()}` }, cache: "no-store" });
        const state = response.ok ? await response.json() as EssayUploadState : null;
        if (state?.gradingStatus === "graded") setGraded(true);
      })().catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [open, autoGrade, graded, submissionId, getToken]);

  const handleState = useCallback((state: EssayUploadState) => {
    setAutoGrade(state.autoGrade === true);
    if (state.gradingStatus === "graded") setGraded(true);
    if (state.finalized || !state.uploadOpen) setFinalized(true);
  }, []);

  const finalize = async () => {
    setFinalizing(true);
    setFinalizeFailed(false);
    try {
      const response = await post();
      if (!response.ok) throw new Error("FINALIZE_FAILED");
      setFinalized(true);
    } catch {
      setFinalizeFailed(true);
    } finally {
      setFinalizing(false);
    }
  };

  if (!open) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
        <CourseReturnBar />
        <div className="result-pop w-full max-w-md overflow-hidden rounded-[2rem] border border-gray-200 bg-white text-center shadow-[var(--shadow-lift)]">
          <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 px-8 py-9 text-white">
            <div aria-hidden="true" className="edu-dots absolute inset-0 opacity-50 mix-blend-overlay" />
            <span className="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur"><Hourglass size={26} aria-hidden="true" /></span>
            <h1 className="relative font-display text-xl font-extrabold">Đã nộp bài</h1>
            <p className="relative mt-1 text-sm text-white/85">{title}</p>
          </div>
          <div className="px-8 py-7">
            <div role="status">
              <p className="font-display text-lg font-bold text-gray-900">{graded ? "Bài đã chấm xong" : autoGrade ? "AI đang chấm bài của em" : "Chờ giáo viên chấm phần tự luận"}</p>
              <p className="mt-2 text-sm leading-6 text-gray-600">{graded ? "Em xem điểm và nhận xét từng câu ngay bây giờ được rồi." : autoGrade ? "Thường mất vài phút. Em có thể đóng trang này, khi có điểm hệ thống sẽ báo qua app và email." : <>Điểm và bài chữa sẽ hiện trong <b className="text-gray-700">Kết quả của em</b> khi giáo viên chấm xong toàn bộ.</>}</p>
            </div>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <Link href={graded ? `/student/review/${submissionId}` : "/student/history"} className="edu-btn inline-flex min-h-12 items-center justify-center rounded-2xl px-4 text-sm font-semibold text-white">{graded ? "Xem điểm" : "Kết quả của em"}</Link>
              <Link href="/" className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50">Về trang chủ</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const urgent = remaining < 60_000;
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-3 py-5 sm:px-5 lg:py-8">
      <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-[var(--shadow-soft)] sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><CheckCircle2 size={14} aria-hidden="true" />{essayOnly ? "Đã hết phần làm bài" : "Đã nộp Phần I–III"}</p>
            <h1 className="mt-1 font-display text-xl font-extrabold text-gray-900">Nộp bài làm tự luận</h1>
            <p className="mt-1 text-sm text-gray-500">{title}</p>
          </div>
          <div role="timer" aria-live="polite" className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 ${urgent ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200" : "bg-brand-50 text-brand-700 ring-1 ring-brand-100"}`}>
            <Clock3 size={20} aria-hidden="true" />
            <span>
              <span className="block font-display text-2xl font-extrabold tabular-nums leading-none">{formatRemaining(remaining)}</span>
              <span className="text-[11px] font-semibold">còn lại để nộp ảnh</span>
            </span>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2.5 text-xs leading-5 text-gray-600">
          <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{essayOnly ? "Chụp rõ từng trang bài làm theo đúng thứ tự." : "Phần trắc nghiệm đã khóa, không sửa được nữa."} Hết giờ, hệ thống tự hoàn tất với những trang đã tải lên.
        </p>
      </div>

      <div className="mt-4">
        <EssayUploadPanel submissionId={submissionId} getToken={getToken} onStateLoaded={handleState} />
      </div>

      {/* Dính đáy màn hình: nhiều trang ảnh cũng không đẩy nút khuất khỏi tầm mắt. */}
      <div className="sticky bottom-0 z-10 -mx-3 mt-4 border-t border-gray-200 bg-white px-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] pt-3 sm:-mx-5 sm:px-5 short:static">
        <button type="button" onClick={() => { setFinalizeFailed(false); setAsking(true); }} disabled={uploading} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 text-base font-semibold text-white shadow-lg shadow-emerald-700/30 transition hover:bg-emerald-800 disabled:bg-gray-500 disabled:shadow-none">
          {uploading ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
          {uploading ? "Chờ gửi xong ảnh…" : "Hoàn tất nộp bài"}
        </button>
      </div>

      {asking && (
        <ExamDialog labelledBy="finalize-title" describedBy="finalize-detail" onEscape={() => { if (!finalizing) setAsking(false); }}>
          <div className="w-full max-w-sm rounded-[2rem] border border-gray-100 bg-white p-7 text-center shadow-2xl">
            <h2 id="finalize-title" className="font-display text-xl font-extrabold text-gray-900">Hoàn tất nộp bài?</h2>
            <p id="finalize-detail" className="mt-2 text-base leading-7 text-gray-600">{essayFinalizeQuestion(files.length, essayCount)}</p>
            {unsent && <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold leading-6 text-amber-900">Còn {unsent}. Hoàn tất bây giờ thì bài nộp thiếu ảnh đó.</p>}
            {finalizeFailed && <p role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold leading-6 text-rose-800">Chưa hoàn tất được. Kiểm tra mạng rồi bấm lại, ảnh đã tải vẫn được giữ.</p>}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
              <button type="button" data-autofocus onClick={() => setAsking(false)} disabled={finalizing} className="edu-btn min-h-12 flex-1 rounded-2xl px-4 text-sm font-semibold text-white disabled:opacity-50">Kiểm tra lại ảnh</button>
              <button type="button" onClick={() => void finalize()} disabled={finalizing} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-gray-300 px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60">
                {finalizing && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}{finalizing ? "Đang nộp…" : "Hoàn tất"}
              </button>
            </div>
          </div>
        </ExamDialog>
      )}
    </div>
  );
}
