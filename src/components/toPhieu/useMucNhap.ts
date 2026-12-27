"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dongGoi, gopNhap, moGoi, type GoiNhap, type MucCau } from "@/lib/toPhieu/mucNhap";
import type { BaiLam } from "@/lib/toPhieu/logic";
import { INK_MAX_CHARS } from "@/utils/paperInk";

const TIEN_TO = "paper-ink:";
const DAY_LEN_MS = 30_000;
const CHO_NHAP_CU_MS = 4000;
const GIU_TREN_MAY_MS = 3 * 24 * 60 * 60 * 1000;

export function docNhapMay(submissionId: string): GoiNhap | null {
  try {
    const luu = JSON.parse(localStorage.getItem(TIEN_TO + submissionId) ?? "null") as { ink?: string } | null;
    return moGoi(luu?.ink);
  } catch { return null; }
}

/** Bản trên máy chỉ để tải lại trang không mất nét; cũ quá thì dọn cho nhẹ máy. */
function donMay() {
  try {
    for (const khoa of Object.keys(localStorage)) {
      if (!khoa.startsWith(TIEN_TO)) continue;
      const luc = Number((JSON.parse(localStorage.getItem(khoa) ?? "{}") as { luc?: number }).luc ?? 0);
      if (Date.now() - luc > GIU_TREN_MAY_MS) localStorage.removeItem(khoa);
    }
  } catch { /* bộ nhớ trình duyệt bị chặn */ }
}

export async function taiNhapMayChu(submissionId: string, getToken: () => Promise<string>): Promise<GoiNhap | null> {
  const tra = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/ink`, { cache: "no-store", headers: { Authorization: `Bearer ${await getToken()}` } });
  if (!tra.ok) return null;
  return moGoi((await tra.json() as { ink?: string | null }).ink);
}

/**
 * Nháp trên đề: ghi vào máy ngay, đẩy lên máy chủ mỗi 30 giây khi có thay đổi. Lỗi mạng hay R2
 * chỉ làm chậm việc đẩy nháp, không báo cho em và không đụng tới đáp án.
 * `submissionId` null: bản thử trên máy, chỉ lưu tại chỗ với khóa "thu".
 */
export function useMucNhap(submissionId: string | null, getToken: (() => Promise<string>) | null) {
  const khoa = submissionId ?? "thu";
  const goi = useRef<GoiNhap>({ muc: {}, de: null });
  const [dau, setDau] = useState<{ dot: number; goi: GoiNhap } | null>(null);
  const chuaDay = useRef(false);
  const dangDay = useRef(false);
  const dayTiep = useRef(false);
  const thoiDay = useRef(false);
  const dayRef = useRef<() => Promise<void>>(async () => {});
  const hen = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ghiMay = useCallback(() => {
    if (hen.current) clearTimeout(hen.current);
    hen.current = null;
    try { localStorage.setItem(TIEN_TO + khoa, JSON.stringify({ luc: Date.now(), ink: dongGoi(goi.current) })); } catch { /* máy hết chỗ lưu */ }
  }, [khoa]);

  const day = useCallback(async () => {
    if (hen.current) ghiMay();
    if (dangDay.current) { dayTiep.current = chuaDay.current; return; }
    if (!submissionId || !getToken || !chuaDay.current || thoiDay.current) return;
    dangDay.current = true;
    chuaDay.current = false;
    try {
      const body = JSON.stringify({ ink: dongGoi(goi.current) });
      if (body.length > INK_MAX_CHARS) { thoiDay.current = true; return; }
      const tra = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/ink`, {
        method: "PUT",
        // Trình duyệt chỉ cho gửi tiếp sau khi rời trang nếu gói dưới 64 KB.
        keepalive: body.length < 60_000,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` },
        body,
      });
      // Bài đã khóa hoặc máy chủ chưa bật kho riêng: thôi, không thử mãi.
      if ([400, 404, 409, 501].includes(tra.status)) thoiDay.current = true;
      else if (!tra.ok) chuaDay.current = true;
    } catch {
      chuaDay.current = true;
    } finally {
      dangDay.current = false;
    }
    // Nét vẽ thêm hoặc lệnh đẩy lúc nộp bài đến giữa chừng: đẩy tiếp ngay, không chờ nhịp sau.
    if (dayTiep.current) { dayTiep.current = false; await dayRef.current(); }
  }, [getToken, ghiMay, submissionId]);

  useEffect(() => {
    let huy = false;
    donMay();
    const may = docNhapMay(khoa);
    let daMo = false;
    /** Mở đề đúng một lần: vẽ lại đề giữa chừng sẽ làm mất nét em đang khoanh. */
    const mo = (g: GoiNhap | null) => {
      if (huy) return;
      if (g) goi.current = gopNhap(g, goi.current);
      if (!daMo) setDau({ dot: 1, goi: goi.current });
      daMo = true;
    };
    if (may || !submissionId || !getToken) queueMicrotask(() => mo(may));
    else {
      taiNhapMayChu(submissionId, getToken).then(mo).catch(() => mo(null));
      // Mạng chậm: không bắt em chờ. Bản cũ về sau vẫn được gộp để không mất, chỉ không hiện lại lúc này.
      const hen = setTimeout(() => mo(null), CHO_NHAP_CU_MS);
      return () => { huy = true; clearTimeout(hen); };
    }
    return () => { huy = true; };
  }, [khoa, submissionId, getToken]);

  useEffect(() => { dayRef.current = day; }, [day]);
  useEffect(() => {
    const nhip = setInterval(() => void dayRef.current(), DAY_LEN_MS);
    const an = () => { if (document.hidden) void dayRef.current(); };
    document.addEventListener("visibilitychange", an);
    return () => { clearInterval(nhip); document.removeEventListener("visibilitychange", an); void dayRef.current(); };
  }, []);

  const doi = useCallback(() => {
    chuaDay.current = true;
    if (hen.current) clearTimeout(hen.current);
    hen.current = setTimeout(ghiMay, 800);
  }, [ghiMay]);
  const onMuc = useCallback((cau: string, muc: MucCau) => { goi.current = { ...goi.current, muc: { ...goi.current.muc, [cau]: muc } }; doi(); }, [doi]);
  const onDe = useCallback((de: BaiLam | null) => { goi.current = { ...goi.current, de }; doi(); }, [doi]);
  const xoa = useCallback(() => {
    goi.current = { muc: {}, de: null };
    try { localStorage.removeItem(TIEN_TO + khoa); } catch { /* như trên */ }
    setDau((cu) => ({ dot: (cu?.dot ?? 0) + 1, goi: goi.current }));
  }, [khoa]);

  return { dau, onMuc, onDe, day, xoa };
}
