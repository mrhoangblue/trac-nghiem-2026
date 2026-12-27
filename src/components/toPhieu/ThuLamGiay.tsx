"use client";

import { useRef, useState, type ReactNode } from "react";
import { EMPTY_SHEET, sheetProblems, type SheetId } from "@/utils/paperSheet";
import type { CauHoi } from "./CauDe";
import LamGiay, { type DieuKhienGiay } from "./LamGiay";

/** Vỏ của trang thử trên máy: giữ đáp án trong tab, không đăng nhập, không nộp bài. */
export default function ThuLamGiay({ tieuDe, cau, tuTo }: { tieuDe: string; cau: CauHoi[]; tuTo: boolean }) {
  const [p1Ans, setP1] = useState<Record<number, number>>({});
  const [p2Ans, setP2] = useState<Record<number, (boolean | null)[]>>({});
  const [p3Ans, setP3] = useState<Record<number, string>>({});
  const [daTo, setDaTo] = useState<SheetId>(EMPTY_SHEET);
  const [soat, setSoat] = useState<{ noi: ReactNode } | null>(null);
  const dieuKhien = useRef<DieuKhienGiay>(null);
  const loiSo = sheetProblems({ paperStyle: "copy", sheetRequired: true, sheet: daTo, studentNumber: "120105", examCode: "101" });
  return (
    <>
      <LamGiay dieuKhien={dieuKhien} tieuDe={tieuDe} phut={90} cau={cau} maDe="101" soBaoDanh="120105" daTo={daTo} onToSo={setDaTo} tuChon batTuTo={tuTo} p1Ans={p1Ans} p2Ans={p2Ans} p3Ans={p3Ans}
        onP1={(id, v) => setP1((cu) => { const m = { ...cu }; if (v === null) delete m[id]; else m[id] = v; return m; })}
        onP2={(id, y, v) => setP2((cu) => ({ ...cu, [id]: Array.from({ length: 4 }, (_, i) => (i === y ? v : cu[id]?.[i] ?? null)) }))}
        onP3={(id, v) => setP3((cu) => ({ ...cu, [id]: v }))}
        submissionId={null} getToken={null} dongHo={null} onNop={() => setSoat({ noi: dieuKhien.current?.soat() })} />
      {soat && (
        <div role="dialog" aria-modal="true" aria-label="Soát phiếu" className="fixed inset-0 z-[70] grid place-items-center bg-gray-900/50 p-4">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5">
            <h2 className="text-lg font-bold">Bản thử: bài không được gửi đi</h2>
            {loiSo.length > 0 && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">Em <b>{loiSo.join(" và ")}</b>. Bài thật phải tô đúng mới nộp được.</p>}
            {soat.noi}
            <button type="button" autoFocus onClick={() => { setSoat(null); if (loiSo.length) dieuKhien.current?.toiSo(); }} className="mt-4 min-h-11 w-full rounded-lg bg-blue-700 font-bold text-white">{loiSo.length ? "Tô ngay" : "Quay lại làm bài"}</button>
          </div>
        </div>
      )}
    </>
  );
}
