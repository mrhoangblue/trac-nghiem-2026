"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, PenLine } from "lucide-react";
import type { ParsedQuestion } from "@/utils/latexParser";
import { lapBang, tuDapAn, type BangCau, type DapAn } from "@/lib/toPhieu/logic";
import type { GoiNhap } from "@/lib/toPhieu/mucNhap";
import CauDe from "./CauDe";
import { docNhapMay, taiNhapMayChu } from "./useMucNhap";

/** Nháp của một bài đã nộp; null khi không làm kiểu thi giấy hoặc đã quá 30 ngày. */
export function useNhapXemLai(submissionId: string | null, getToken: (() => Promise<string>) | null): GoiNhap | null {
  const [goi, setGoi] = useState<{ id: string; goi: GoiNhap | null } | null>(null);
  useEffect(() => {
    if (!submissionId || !getToken) return;
    let huy = false;
    // Vừa nộp xong thì bản trên máy đầy đủ nhất; máy khác hoặc giáo viên thì lấy từ máy chủ.
    const may = docNhapMay(submissionId);
    (may ? Promise.resolve(may) : taiNhapMayChu(submissionId, getToken))
      .then((g) => { if (!huy) setGoi({ id: submissionId, goi: g }); })
      .catch((error) => console.warn("Không tải được nháp:", error));
    return () => { huy = true; };
  }, [submissionId, getToken]);
  return goi && goi.id === submissionId ? goi.goi : null;
}

/** Dựng lại câu hỏi đúng bề rộng lúc em viết rồi thu phóng cả khối, nên nét nằm đúng chỗ trên mọi máy. */
function BanViet({ cau, bang, goi, dapAn }: { cau: ParsedQuestion; bang: BangCau; goi: GoiNhap; dapAn: DapAn }) {
  const { so } = bang.cho.get(cau.id)!;
  const muc = goi.muc[`${cau.type}-${so}`];
  const [rongViet, coChu] = muc.co ?? [720, 18];
  const [phong, setPhong] = useState(0);
  const do_ = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setPhong(Math.min(1.25, el.clientWidth / rongViet)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [rongViet]);
  const de = goi.de ?? tuDapAn(bang, dapAn);
  return (
    <div ref={do_} className="overflow-hidden bg-white">
      {phong > 0 && (
        <div className="exam-reading @container text-gray-900" style={{ width: rongViet, fontSize: coChu, lineHeight: 1.55, zoom: phong }}>
          <CauDe chiXem cau={cau} so={so} muc={muc} p1={de.p1[so]} p2={de.p2[so]} p3={de.p3[so]} />
        </div>
      )}
    </div>
  );
}

/** Mục "Nét bút trên đề" trong màn xem lại, chỉ hiện ở câu có nét. */
export default function NetXemLai({ cau, tatCa, goi, dapAn }: { cau: ParsedQuestion; tatCa: ParsedQuestion[]; goi: GoiNhap; dapAn: DapAn }) {
  const [mo, setMo] = useState(false);
  const bang = lapBang(tatCa);
  const cho = bang.cho.get(cau.id);
  if (!cho || !goi.muc[`${cau.type}-${cho.so}`]) return null;
  return (
    <details onToggle={(e) => setMo(e.currentTarget.open)} className="group mb-3 rounded-2xl border border-gray-200">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-gray-800 [&::-webkit-details-marker]:hidden">
        <PenLine size={16} className="text-blue-700" aria-hidden="true" />Nét bút trên đề
        <ChevronDown size={16} aria-hidden="true" className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      {mo && <div className="border-t border-gray-200 px-4 py-2"><BanViet cau={cau} bang={bang} goi={goi} dapAn={dapAn} /></div>}
    </details>
  );
}
