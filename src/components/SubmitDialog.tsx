"use client";

import { AlertTriangle, Flag, Send } from "lucide-react";
import ExamDialog from "@/components/ExamDialog";

const LINK = "inline-flex h-11 min-w-11 items-center justify-center rounded-xl px-2 text-sm font-bold ring-1";

/** Hỏi lại trước khi nộp: còn câu nào trống, câu nào em đã đánh dấu, bấm số câu để quay lại làm. */
export default function SubmitDialog({ headline, minutesLeft, missingText, note, unfinished, flagged, onGo, onClose, onSubmit }: {
  /** Lời nhắc của giáo viên khi nộp sớm. */
  headline: string;
  /** Số phút còn lại khi nộp sớm; null = không nhắc. */
  minutesLeft: number | null;
  missingText: string;
  note?: string;
  /** Số thứ tự câu (từ 1). */
  unfinished: number[];
  flagged: number[];
  onGo: (questionNumber: number) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const warn = minutesLeft !== null || missingText !== "";
  const title = minutesLeft !== null ? headline : missingText ? "Em chưa làm xong" : "Nộp bài?";
  return (
    <ExamDialog labelledBy="submit-title" describedBy="submit-detail" onEscape={onClose}>
      <div className="result-pop max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[2rem] border border-gray-100 bg-white p-6 shadow-2xl sm:p-8">
        <div className="text-center">
          <span className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg ${warn ? "from-amber-400 to-orange-500 shadow-orange-500/30" : "from-emerald-500 to-teal-500 shadow-emerald-500/30"}`}>
            {warn ? <AlertTriangle size={26} aria-hidden="true" /> : <Send size={24} aria-hidden="true" />}
          </span>
          <h2 id="submit-title" className="text-balance font-display text-xl font-extrabold leading-snug text-gray-900">{title}</h2>
          <p id="submit-detail" className="mt-2 text-base leading-relaxed text-gray-600">
            {warn ? <>Em còn {minutesLeft !== null && <strong className="font-bold text-orange-700">{minutesLeft} phút</strong>}{minutesLeft !== null && missingText && ", "}{missingText && <strong className="font-bold text-orange-700">{missingText}</strong>}.</> : "Em đã trả lời hết các câu. Nộp rồi thì không sửa được nữa."}
          </p>
          {note && <p className="mt-2 text-sm leading-6 text-gray-700">{note}</p>}
        </div>
        {unfinished.length > 0 && (
          <div className="mt-5">
            <p className="text-sm font-semibold text-gray-700">Bấm số câu để làm tiếp</p>
            <div className="mt-2 flex flex-wrap gap-2">{unfinished.map((number) => <button key={number} type="button" onClick={() => onGo(number)} aria-label={`Đến câu ${number}`} className={`${LINK} bg-amber-50 text-amber-900 ring-amber-300 hover:bg-amber-100`}>{number}</button>)}</div>
          </div>
        )}
        {flagged.length > 0 && (
          <div className="mt-5">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-700"><Flag size={15} aria-hidden="true" />Câu em đánh dấu xem lại</p>
            <div className="mt-2 flex flex-wrap gap-2">{flagged.map((number) => <button key={number} type="button" onClick={() => onGo(number)} aria-label={`Xem lại câu ${number}`} className={`${LINK} bg-white text-gray-800 ring-gray-300 hover:bg-gray-50`}>{number}</button>)}</div>
          </div>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <button data-autofocus type="button" onClick={onClose} className="edu-btn min-h-12 flex-1 rounded-2xl px-4 text-sm font-semibold text-white">Làm tiếp</button>
          <button type="button" onClick={onSubmit} className="min-h-12 flex-1 rounded-2xl border border-gray-300 px-4 text-sm font-semibold text-gray-800 transition-colors hover:bg-gray-50">{warn ? "Vẫn nộp bài" : "Nộp bài"}</button>
        </div>
      </div>
    </ExamDialog>
  );
}
