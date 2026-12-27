"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { ChevronDown, CheckCircle2, ClipboardCheck, DoorOpen, PenLine, Settings2, Undo2 } from "lucide-react";
import ConnectionNotice from "@/components/ConnectionNotice";
import { CODE_COLUMNS, filledCount, fillState, printedCode, SBD_COLUMNS, toggleDigit, type FillState, type SheetId } from "@/utils/paperSheet";
import mauJson from "@/lib/toPhieu/phieu.json";
import { BAI_TRONG, chonMau, demDaLam, lapBang, oThanhLuu, soSanh, toO, tuDapAn, type BaiLam, type DapAn, type MauPhieu, type O, type Phan } from "@/lib/toPhieu/logic";
import CauDe, { type CauHoi } from "./CauDe";
import TamPhieu, { type CauDangLam } from "./TamPhieu";
import { useMucNhap } from "./useMucNhap";
import "./toPhieu.css";

const MAU = mauJson as unknown as Record<string, MauPhieu>;
const PHAN = [
  { sec: "P1", type: "multiple_choice", mau: "border-indigo-500", ten: "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.", ghi: "Mỗi câu hỏi học sinh chỉ chọn một phương án." },
  { sec: "P2", type: "true_false", mau: "border-pink-500", ten: "PHẦN II. Câu trắc nghiệm đúng sai.", ghi: "Trong mỗi ý a), b), c), d) ở mỗi câu, học sinh chọn đúng hoặc sai." },
  { sec: "P3", type: "short_answer", mau: "border-teal-500", ten: "PHẦN III. Câu trắc nghiệm trả lời ngắn.", ghi: "Học sinh ghi đáp số, tối đa 4 ký tự." },
] as const;
/** Từ bề rộng này phiếu đứng cố định bên phải; hẹp hơn thì là popup. */
const RONG_HAI_COT = 1000;

type VungPhieu = Phan | "SBD" | "MaDe";
const TRANG_THAI: Record<FillState, string> = { empty: "Chưa tô", partial: "Chưa tô đủ", wrong: "Tô sai, em sửa lại", ok: "Đã tô" };

/** Gần thì cuộn mượt cho em khỏi lạc; xa hơn hai màn hình thì tới thẳng, khỏi chờ. */
function cuonDi(el: HTMLElement, top: number) {
  el.scrollBy({ top, behavior: Math.abs(top) > el.clientHeight * 2 ? "auto" : "smooth" });
}

/** Việc màn làm bài cần gọi vào đây. */
export interface DieuKhienGiay {
  /** Chỗ cần soát trước khi nộp: khoanh khác phiếu, Phần III tô sai cách. */
  soat: () => ReactNode;
  /** Mở phiếu đúng chỗ số báo danh hoặc mã đề còn phải tô. */
  toiSo: () => void;
  /** Cuộn tới câu thứ `thu` trong đề (từ 0). */
  toi: (thu: number) => void;
  /** Đẩy nháp lên máy chủ ngay. */
  dayNhap: () => void;
}

interface Props extends DapAn {
  dieuKhien?: Ref<DieuKhienGiay>;
  tieuDe: string;
  phut: number;
  cau: CauHoi[];
  maDe: string | null;
  /** Bắt tự tô: khoanh trên đề không chép sang phiếu. */
  batTuTo: boolean;
  /** Học sinh được tự chọn cách làm: cho đổi "tự chép sang phiếu" giữa chừng. */
  tuChon: boolean;
  /** Số báo danh em phải tô; trống khi em không thuộc lớp nào của đề. */
  soBaoDanh?: string;
  /** Số báo danh, mã đề em đã tô. */
  daTo: SheetId;
  onToSo: (s: SheetId) => void;
  /** Đáp án của PHIẾU, theo id câu: đây là phần được chấm. null / "" là tẩy. */
  onP1: (id: number, v: number | null) => void;
  onP2: (id: number, y: number, v: boolean | null) => void;
  onP3: (id: number, v: string) => void;
  /** Em vừa làm câu này (kể cả khi chỉ khoanh trên đề), để ghi thời gian từng câu. */
  onLamCau?: (id: number) => void;
  submissionId: string | null;
  getToken: (() => Promise<string>) | null;
  dongHo: ReactNode;
  nhan?: ReactNode;
  dangNop?: boolean;
  onNop: () => void;
  onThoat?: () => void;
  /** Đổi sang làm từng câu; đáp án trên phiếu giữ nguyên. */
  onDoiCach?: () => void;
}

export default function LamGiay({ dieuKhien, tieuDe, phut, cau, maDe, soBaoDanh, daTo, onToSo, batTuTo, tuChon, p1Ans, p2Ans, p3Ans, onP1, onP2, onP3, onLamCau, submissionId, getToken, dongHo, nhan, dangNop, onNop, onThoat, onDoiCach }: Props) {
  const bang = useMemo(() => lapBang(cau), [cau]);
  const { counts } = bang;
  const tong = cau.length;
  const phan = useMemo(() => PHAN.map((p) => ({ ...p, cau: cau.filter((c) => c.type === p.type) })), [cau]);
  const phieu = useMemo(() => tuDapAn(bang, { p1Ans, p2Ans, p3Ans }), [bang, p1Ans, p2Ans, p3Ans]);
  const { dau, onMuc, onDe, day, xoa } = useMucNhap(submissionId, getToken);

  /** Đáp án khoanh trên đề khi tự tô; null: đề và phiếu là một. */
  const [deRieng, setDeRieng] = useState<BaiLam | null>(batTuTo ? BAI_TRONG : null);
  const [dotMo, setDotMo] = useState(0);
  if (dau && dau.dot !== dotMo) {
    // Vừa đọc xong bản lưu: lấy lại phần khoanh riêng trên đề.
    setDotMo(dau.dot);
    setDeRieng(dau.goi.de ?? (batTuTo ? BAI_TRONG : null));
  }
  const de = deRieng ?? phieu;

  const [mau, setMau] = useState(() => chonMau(MAU, counts) ?? "a4");
  const [hieu, setHieu] = useState<"hlt" | "royal">("hlt");
  const [butNhap, setButNhap] = useState(false);
  const [moPhieu, setMoPhieu] = useState(false);
  const [moCaiDat, setMoCaiDat] = useState(false);
  const [dangLam, setDangLam] = useState<CauDangLam | null>(null);
  /** Các câu vừa thêm nét nháp, theo thứ tự, cho nút Hoàn tác. */
  const [netVua, setNetVua] = useState<string[]>([]);
  const [boNet, setBoNet] = useState<Record<string, number>>({});
  const [xem, setXem] = useState<{ sec: VungPhieu | null; luc: number } | null>(null);
  const [nhac, setNhac] = useState<string | null>(null);
  const [haiCot, setHaiCot] = useState<boolean | null>(null);
  const [ngang, setNgang] = useState(false);
  const [tiLe, setTiLe] = useState<number | null>(null);
  const vung = useRef<HTMLDivElement>(null);

  // ── Số báo danh và mã đề: em nhìn trên đề rồi tự tô vào phiếu ──
  // Lúc làm bài chỉ cho biết đã tô đủ chưa. Tô sai số thì lúc nộp mới báo; chỗ vừa bị báo sai giữ dấu tới khi em sửa.
  const [bao, setBao] = useState<SheetId | null>(null);
  const saiSbd = Boolean(soBaoDanh && bao?.sbd === daTo.sbd && fillState(daTo.sbd, soBaoDanh) !== "ok");
  const saiMa = Boolean(maDe && bao?.ma === daTo.ma && fillState(daTo.ma, maDe) !== "ok");
  const trangThai = (gia: string, dung: string, sai: boolean): FillState => { const du = filledCount(gia, dung); return sai && du === "ok" ? "wrong" : du; };
  const ttSbd = soBaoDanh ? trangThai(daTo.sbd, soBaoDanh, saiSbd) : null;
  const ttMa = maDe ? trangThai(daTo.ma, printedCode(maDe), saiMa) : null;
  const canTo = useMemo(() => [...(ttSbd && ttSbd !== "ok" ? ["SBD" as const] : []), ...(ttMa && ttMa !== "ok" ? ["MaDe" as const] : [])], [ttSbd, ttMa]);

  useEffect(() => {
    const el = vung.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { setHaiCot(el.clientWidth >= RONG_HAI_COT); setNgang(el.clientHeight < 480 && el.clientWidth > el.clientHeight); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!nhac) return;
    const t = setTimeout(() => setNhac(null), 4500);
    return () => clearTimeout(t);
  }, [nhac]);
  // Tải sẵn hình phiếu: bấm mở popup là thấy ngay.
  useEffect(() => { new Image().src = `/phieu/${hieu}-${mau}.svg`; }, [hieu, mau]);

  // Trạng thái mới nhất cho các hàm gọi lại ổn định (22 câu không vẽ lại khi chỉ một câu đổi).
  const moi = useRef({ deRieng, phieu, daTo, soBaoDanh, maDe, haiCot, onToSo, onP1, onP2, onP3, onLamCau });
  useEffect(() => { moi.current = { deRieng, phieu, daTo, soBaoDanh, maDe, haiCot, onToSo, onP1, onP2, onP3, onLamCau }; });

  const onNet = useCallback((c: string, them: boolean) => setNetVua((cu) => (them ? [...cu, c] : cu.filter((x) => x !== c))), []);
  const hoanTac = useCallback(() => {
    const c = netVua[netVua.length - 1];
    if (!c) return;
    setNetVua(netVua.slice(0, -1));
    setBoNet((cu) => ({ ...cu, [c]: (cu[c] ?? 0) + 1 }));
  }, [netVua]);
  useEffect(() => {
    const phim = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !(e.target as Element).closest?.("input,textarea")) { e.preventDefault(); hoanTac(); }
    };
    window.addEventListener("keydown", phim);
    return () => window.removeEventListener("keydown", phim);
  }, [hoanTac]);

  const daNhacTo = useRef(false);
  const doiDe = useCallback((b: BaiLam | null) => { moi.current.deRieng = b; setDeRieng(b); onDe(b); }, [onDe]);
  /** Vừa làm một câu trên đề: ghi thời gian và đưa phiếu tới vùng câu đó. */
  const lam = useCallback((sec: Phan, so: number) => {
    moi.current.onLamCau?.(bang.ids[sec][so - 1]);
    // Tự tô: phiếu chỉ mở đúng vùng, không tô sáng câu (như thi thật, em phải tự dò số câu).
    setDangLam({ sec, so, luc: Date.now(), im: Boolean(moi.current.deRieng) });
    if (moi.current.deRieng && !daNhacTo.current) {
      daNhacTo.current = true;
      setNhac("Em đang tự tô phiếu: khoanh trên đề xong nhớ tô sang phiếu, chỉ phiếu được chấm.");
    }
  }, [bang]);
  const deP1 = useCallback((so: number, v: number | null) => {
    lam("P1", so);
    const rieng = moi.current.deRieng;
    if (!rieng) { moi.current.onP1(bang.ids.P1[so - 1], v); return; }
    const p1 = { ...rieng.p1 };
    if (v === null) delete p1[so]; else p1[so] = v;
    doiDe({ ...rieng, p1 });
  }, [bang, doiDe, lam]);
  const deP2 = useCallback((so: number, y: number, v: boolean | null) => {
    lam("P2", so);
    const rieng = moi.current.deRieng;
    if (!rieng) { moi.current.onP2(bang.ids.P2[so - 1], y, v); return; }
    doiDe({ ...rieng, p2: { ...rieng.p2, [so]: Array.from({ length: 4 }, (_, i) => (i === y ? v : rieng.p2[so]?.[i] ?? null)) } });
  }, [bang, doiDe, lam]);
  const deP3 = useCallback((so: number, cot: string[]) => {
    lam("P3", so);
    const rieng = moi.current.deRieng;
    if (!rieng) moi.current.onP3(bang.ids.P3[so - 1], oThanhLuu(cot));
    else doiDe({ ...rieng, p3: { ...rieng.p3, [so]: cot } });
  }, [bang, doiDe, lam]);

  const onTo = useCallback((o: O) => {
    const m = moi.current;
    if (o[0] === "SBD" || o[0] === "MaDe") {
      const cot = Number(o[1].slice(1));
      const sau = o[0] === "SBD" ? { ...m.daTo, sbd: toggleDigit(m.daTo.sbd, cot, o[2], SBD_COLUMNS) } : { ...m.daTo, ma: toggleDigit(m.daTo.ma, cot, o[2], CODE_COLUMNS) };
      const du = (s: SheetId) => ({ SBD: !m.soBaoDanh || filledCount(s.sbd, m.soBaoDanh) === "ok", MaDe: !m.maDe || filledCount(s.ma, printedCode(m.maDe)) === "ok" });
      const truoc = du(m.daTo), nay = du(sau);
      m.daTo = sau;
      m.onToSo(sau);
      // Chỉ đi tiếp lúc vừa tô đủ; đang sửa một số đã tô thì phiếu đứng yên.
      if (truoc[o[0]] || !nay[o[0]]) return;
      const xongSbd = nay.SBD, xongMa = nay.MaDe;
      if (xongSbd && xongMa) setNhac(m.soBaoDanh ? "Đã tô số báo danh và mã đề. Em soát lại rồi làm bài nhé." : "Đã tô mã đề. Em soát lại rồi làm bài nhé.");
      // Xong cụm này thì đưa phiếu tới việc kế tiếp.
      setXem((cu) => ({ sec: !xongSbd ? "SBD" : !xongMa ? "MaDe" : m.haiCot ? null : "P1", luc: (cu?.luc ?? 0) + 1 }));
      return;
    }
    const sec = o[0] as Phan;
    const sau = toO(m.phieu, o);
    const so = Number.parseInt(o[1], 10);
    const id = bang.ids[sec][so - 1];
    m.onLamCau?.(id);
    if (sec === "P1") m.onP1(id, sau.p1[so] ?? null);
    else if (sec === "P2") { const y = "abcd".indexOf(o[1].slice(-1)); m.onP2(id, y, sau.p2[so][y]); }
    else m.onP3(id, oThanhLuu(sau.p3[so]));
  }, [bang]);

  const doiTuChep = (bat: boolean) => {
    if (!bat) { doiDe(phieu); return; }
    // Bật lại: chép những gì đã khoanh trên đề sang phiếu, phần chỉ tô trên phiếu giữ nguyên.
    for (const [so, v] of Object.entries(de.p1)) if (v !== phieu.p1[Number(so)]) onP1(bang.ids.P1[Number(so) - 1], v);
    for (const [so, ys] of Object.entries(de.p2)) ys.forEach((v, y) => { if (v !== null && v !== phieu.p2[Number(so)]?.[y]) onP2(bang.ids.P2[Number(so) - 1], y, v); });
    for (const [so, cot] of Object.entries(de.p3)) if (cot.some(Boolean)) onP3(bang.ids.P3[Number(so) - 1], oThanhLuu(cot));
    doiDe(null);
  };

  const cuonDe = useCallback((sec: Phan, so: number, phanTren: number) => {
    const khungDe = vung.current?.querySelector<HTMLElement>("[data-de]");
    const c = khungDe?.querySelector(`[data-cau="${PHAN.find((p) => p.sec === sec)!.type}-${so}"]`);
    if (!khungDe || !c) return;
    const khung = khungDe.getBoundingClientRect(), r = c.getBoundingClientRect();
    const day = khung.top + khung.height * phanTren;
    if (r.top < khung.top || r.bottom > day) cuonDi(khungDe, r.top < khung.top ? r.top - khung.top - 16 : Math.min(r.bottom - day, r.top - khung.top - 16));
  }, []);
  /** Chạm số câu trên phiếu: đưa đề tới câu đó và nháy nhẹ cho em thấy. */
  const toiCau = useCallback((sec: Phan, so: number) => {
    cuonDe(sec, so, haiCot === false && !ngang ? 0.42 : 1);
    vung.current?.querySelector(`[data-de] [data-cau="${PHAN.find((p) => p.sec === sec)!.type}-${so}"]`)?.animate([{ backgroundColor: "#fef3c7" }, { backgroundColor: "transparent" }], 1400);
  }, [cuonDe, haiCot, ngang]);
  const phieuDangMo = haiCot === false && moPhieu;
  /** Nút I, II, III: phiếu popup đang mở thì lật phiếu, không thì lật đề. */
  const toiPhan = (sec: Phan | null) => {
    if (phieuDangMo) { setXem((cu) => ({ sec, luc: (cu?.luc ?? 0) + 1 })); return; }
    const khungDe = vung.current?.querySelector<HTMLElement>("[data-de]");
    const p = khungDe?.querySelector(`[data-phan="${sec}"]`);
    if (khungDe && p) cuonDi(khungDe, p.getBoundingClientRect().top - khungDe.getBoundingClientRect().top - 12);
  };
  // Popup vừa mở che nửa dưới: kéo câu vừa làm lên phần đề còn thấy.
  useEffect(() => {
    if (moPhieu && haiCot === false && dangLam) cuonDe(dangLam.sec, dangLam.so, ngang ? 1 : 0.42);
    // Chỉ chạy lúc vừa mở popup; sau đó em tự cuộn đề.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moPhieu]);

  const daLam = demDaLam(phieu);
  /** Popup đang mở ở chỗ số báo danh, mã đề: cao hơn cho đủ mười hàng số. */
  const dangToSo = canTo.length > 0 && (xem ? xem.sec === "SBD" || xem.sec === "MaDe" : !dangLam);
  /** Số cần tô in ở đầu đề: đưa đề về đầu để vừa nhìn vừa tô. */
  const veDauDe = () => vung.current?.querySelector("[data-de]")?.scrollTo({ top: 0 });
  /** Nút trên đề: tới cụm chưa tô đủ, không để lộ cụm nào sai. */
  const denSo = () => { veDauDe(); setMoPhieu(true); setXem((cu) => ({ sec: canTo[0] ?? "SBD", luc: (cu?.luc ?? 0) + 1 })); };
  /** Gọi từ hộp nộp bài, nơi em vừa được báo sai: đánh dấu và tới đúng cụm sai. */
  const toiSo = () => {
    veDauDe(); setMoPhieu(true); setBao(daTo);
    const sai = soBaoDanh && fillState(daTo.sbd, soBaoDanh) !== "ok" ? "SBD" : maDe && fillState(daTo.ma, maDe) !== "ok" ? "MaDe" : "SBD";
    setXem((cu) => ({ sec: sai, luc: (cu?.luc ?? 0) + 1 }));
  };
  useImperativeHandle(dieuKhien, () => ({
    dayNhap: () => void day(),
    toiSo,
    toi: (thu) => {
      const cho = bang.cho.get(cau[thu]?.id);
      if (!cho) return;
      setDangLam({ sec: cho.sec, so: cho.so, luc: Date.now() });
      cuonDe(cho.sec, cho.so, haiCot === false && moPhieu && !ngang ? 0.42 : 1);
    },
    soat: () => {
      const kiem = soSanh(de, phieu, counts);
      if (!kiem.lech.length && !kiem.saiCach.length) return null;
      return (
        <div className="mt-4 grid gap-2 text-left text-sm leading-6">
          {kiem.lech.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-3 text-amber-950">
              <b>{kiem.lech.length} chỗ khoanh trên đề khác với phiếu.</b> Chỉ phiếu được chấm.
              <ul className="mt-1">{kiem.lech.slice(0, 8).map((l) => <li key={l.cau}>{l.cau}: đề khoanh {l.de}, phiếu {l.phieu === "trống" ? "còn trống" : `tô ${l.phieu}`}</li>)}</ul>
              {kiem.lech.length > 8 && <p>và {kiem.lech.length - 8} chỗ nữa.</p>}
            </div>
          )}
          {kiem.saiCach.length > 0 && <p className="rounded-xl bg-rose-50 p-3 text-rose-950"><b>Phần III tô chưa thành số:</b> câu {kiem.saiCach.map((s) => s.slice(4)).join(", ")}.</p>}
        </div>
      );
    },
  }));

  const phieuNode = (
    <TamPhieu key={mau} mau={MAU[mau]} hinh={`/phieu/${hieu}-${mau}.svg`} bai={phieu} counts={counts} maDe={daTo.ma} sbd={daTo.sbd} canTo={canTo}
      dangLam={dangLam} nho={!haiCot} onTo={onTo} xem={xem} onToiCau={toiCau} />
  );
  const doiCo = (e: React.PointerEvent) => {
    const r = vung.current!.getBoundingClientRect();
    if (e.buttons) setTiLe(Math.min(65, Math.max(28, ((r.right - e.clientX) / r.width) * 100)));
  };
  const phimCo = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const hien = tiLe ?? (e.currentTarget.nextElementSibling!.clientWidth / vung.current!.clientWidth) * 100;
    setTiLe(Math.min(65, Math.max(28, hien + (e.key === "ArrowLeft" ? 3 : -3))));
  };

  const nutThanh = "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-2.5 text-sm font-bold text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:text-gray-400 disabled:hover:bg-transparent";
  /** Máy nhỏ: thanh cố định dưới đáy, không che đề. Máy to hoặc điện thoại xoay ngang: nằm trong thanh trên. */
  const thanh = (
    <>
      <div role="group" aria-label={phieuDangMo ? "Tới phần trên phiếu" : "Tới phần trong đề"} className="flex items-center rounded-xl border border-gray-200 bg-white">
        {(haiCot || ngang) && <span aria-hidden="true" className="pl-3 pr-1 text-sm text-gray-600">Phần</span>}
        {phan.map((p, i) => p.cau.length > 0 && <button key={p.sec} type="button" onClick={() => toiPhan(p.sec)} aria-label={`Phần ${"I".repeat(i + 1)}`} className={nutThanh}>{"I".repeat(i + 1)}</button>)}
        {phieuDangMo && <button type="button" onClick={() => toiPhan(null)} className={nutThanh}>Cả tờ</button>}
      </div>
      {!phieuDangMo && <button type="button" onClick={hoanTac} disabled={!netVua.length} aria-label="Hoàn tác nét nháp" title="Bỏ nét nháp vừa viết (Ctrl+Z)" className={nutThanh}><Undo2 size={19} aria-hidden="true" /></button>}
      {haiCot === false && (
        <button type="button" aria-expanded={moPhieu} onClick={() => { setXem(null); if (!moPhieu && canTo.length && !dangLam) veDauDe(); setMoPhieu((v) => !v); }} className="relative ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand-950 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-900">
          {moPhieu ? <><ChevronDown size={18} aria-hidden="true" />Ẩn phiếu</> : <><ClipboardCheck size={18} aria-hidden="true" />Phiếu <span className="tabular-nums">{daLam}/{tong}</span></>}
          {!moPhieu && canTo.length > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-amber-500"><span className="sr-only">Còn số báo danh hoặc mã đề chưa tô</span></span>}
        </button>
      )}
    </>
  );
  /** Số in trong từng ô, như ô in sẵn trên đề thi. */
  const oSo = (so: string) => <span className="flex" aria-label={so}>{[...so].map((c, i) => <span key={i} aria-hidden="true" className="-ml-px grid h-8 w-6 place-items-center border border-gray-900 font-mono text-base font-bold first:ml-0 sm:w-7">{c}</span>)}</span>;
  const mucTo = [
    ...(ttSbd ? [{ sec: "SBD" as const, ten: "Số báo danh", so: soBaoDanh!, tt: ttSbd, gia: daTo.sbd, cot: SBD_COLUMNS, ghi: (v: string) => onToSo({ ...daTo, sbd: v }) }] : []),
    ...(ttMa ? [{ sec: "MaDe" as const, ten: "Mã đề", so: printedCode(maDe!), tt: ttMa, gia: daTo.ma, cot: CODE_COLUMNS, ghi: (v: string) => onToSo({ ...daTo, ma: v }) }] : []),
  ];

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100 font-sans text-gray-900">
      <header className="relative z-20 flex shrink-0 items-center gap-1 border-b border-gray-200 bg-white py-1.5 pl-[max(.5rem,env(safe-area-inset-left))] pr-[max(.5rem,env(safe-area-inset-right))] shadow-[0_1px_2px_rgb(16_24_40/.05)] sm:gap-2 lg:px-4 lg:py-2.5">
        {onThoat && <button type="button" onClick={onThoat} aria-label="Thoát" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"><DoorOpen size={20} aria-hidden="true" /></button>}
        <div className={`min-w-0 flex-1 ${onThoat ? "lg:border-l lg:border-gray-200 lg:pl-4" : ""}`}>
          <h1 className="truncate font-display text-sm font-bold leading-tight sm:text-base max-sm:sr-only">{tieuDe}</h1>
          {haiCot && <p className="mt-0.5 truncate text-sm text-gray-600">Đã tô <b className="tabular-nums text-gray-900">{daLam}/{tong}</b> câu{maDe && <> · Mã đề <b className="tabular-nums text-gray-900">{printedCode(maDe)}</b></>}</p>}
        </div>
        {nhan}
        {dongHo}
        {(haiCot || ngang) && thanh}
        <button type="button" aria-pressed={butNhap} aria-label="Viết nháp bằng ngón tay" title="Bật để viết nháp bằng ngón tay (khi bật, đề không cuộn bằng ngón tay)" onClick={() => setButNhap((v) => !v)}
          className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold transition-colors pointer-fine:hidden ${butNhap ? "bg-brand-600 text-white" : "text-gray-700 hover:bg-gray-100"}`}><PenLine size={18} aria-hidden="true" /><span className="hidden xl:inline">Nháp</span></button>
        <button type="button" aria-expanded={moCaiDat} aria-label="Cài đặt phiếu" title="Cài đặt phiếu" onClick={() => setMoCaiDat((v) => !v)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-700 transition-colors hover:bg-gray-100"><Settings2 size={18} aria-hidden="true" /></button>
        <button type="button" onClick={onNop} disabled={dangNop} className="min-h-11 shrink-0 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60 lg:px-6">{dangNop ? "Đang nộp…" : "Nộp bài"}</button>
        <div role="progressbar" aria-label="Số câu đã tô trên phiếu" aria-valuemin={0} aria-valuemax={tong} aria-valuenow={daLam} className="absolute inset-x-0 -bottom-px h-[3px]"><div className="h-full origin-left bg-brand-600 transition-transform duration-300" style={{ transform: `scaleX(${tong ? daLam / tong : 0})` }} /></div>
        {moCaiDat && (
          <div className="absolute right-3 top-full mt-2 grid max-h-[calc(100dvh-5rem)] w-72 gap-3 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-800 shadow-xl" onKeyDown={(e) => { if (e.key === "Escape") setMoCaiDat(false); }}>
            <label className="grid gap-1 font-semibold">Mẫu phiếu
              <select value={mau} onChange={(e) => setMau(e.target.value)} className="min-h-11 rounded-lg border border-gray-300 bg-white px-2 font-normal">
                {Object.entries(MAU).filter(([, m]) => m.counts.every((c, i) => c >= counts[i])).map(([k, m]) => <option key={k} value={k}>{m.ten}</option>)}
              </select>
            </label>
            <label className="grid gap-1 font-semibold">Tiêu đề phiếu
              <select value={hieu} onChange={(e) => setHieu(e.target.value as "hlt" | "royal")} className="min-h-11 rounded-lg border border-gray-300 bg-white px-2 font-normal">
                <option value="hlt">Học Liệu Tốt</option><option value="royal">Hoàng Gia</option>
              </select>
            </label>
            {batTuTo ? <p className="leading-6">Em đang làm theo cách <b>tự tô phiếu</b>. Khoanh trên đề không chép sang phiếu.</p> : tuChon && (
              <label className="flex min-h-11 items-start gap-2.5">
                <input type="checkbox" checked={!deRieng} onChange={(e) => doiTuChep(e.target.checked)} className="mt-0.5 h-5 w-5 accent-brand-600" />
                <span><b>Tự chép sang phiếu</b><br />Tắt đi để tự tô từng câu như thi thật; chỉ phiếu được tính điểm.</span>
              </label>
            )}
            <p className="leading-6 text-gray-700">Chạm số câu trên phiếu để tới câu đó trong đề.</p>
            {onDoiCach && (
              <div className="border-t border-gray-200 pt-3">
                <button type="button" onClick={() => { void day(); onDoiCach(); }} className="min-h-11 w-full rounded-lg border border-gray-300 px-3 font-semibold hover:bg-gray-50">Chuyển sang làm từng câu</button>
                <p className="mt-1.5 text-xs leading-5 text-gray-600">Đáp án trên phiếu được giữ nguyên.</p>
              </div>
            )}
            {!submissionId && <button type="button" onClick={xoa} className="min-h-11 rounded-lg border border-gray-300 px-3 font-semibold hover:bg-gray-50">Xoá hết nháp</button>}
          </div>
        )}
      </header>
      <div className="[&_p]:mx-3 [&_p]:mt-2"><ConnectionNotice /></div>

      <div ref={vung} className="relative flex min-h-0 flex-1" onPointerDown={() => { if (moCaiDat) setMoCaiDat(false); }}>
        <div data-de className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3 sm:px-5 sm:py-6"
          style={{ paddingBottom: !haiCot ? (moPhieu && !ngang ? "calc(50dvh + 1rem)" : "1.5rem") : undefined, marginRight: !haiCot && moPhieu && ngang ? "52%" : undefined }}>
          <div className="exam-reading @container mx-auto max-w-[52rem] rounded-lg border border-gray-200 bg-white px-4 py-6 shadow-[0_1px_3px_rgb(16_24_40/.08)] sm:px-10 sm:py-9" style={{ lineHeight: 1.55 }}>
            <div className="flex flex-col gap-4 border-b-2 border-gray-900 pb-4 @xl:flex-row @xl:items-start @xl:justify-between">
              <div className="min-w-0">
                <p className="text-balance text-lg font-bold leading-snug @xl:text-xl">{tieuDe}</p>
                <p className="mt-1 italic text-gray-700">{tong} câu, thời gian làm bài {phut} phút</p>
              </div>
              {mucTo.length > 0 && (
                <dl className="flex shrink-0 flex-wrap gap-x-5 gap-y-2 font-sans text-sm">
                  {mucTo.map((m) => <div key={m.sec}><dt className="mb-1 font-semibold text-gray-700">{m.ten}</dt><dd>{oSo(m.so)}</dd></div>)}
                </dl>
              )}
            </div>
            {mucTo.length > 0 && (
              <div data-to-so className={`mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-4 py-3 font-sans text-sm ${canTo.length ? "bg-amber-50 text-amber-950" : "bg-gray-100 text-gray-800"}`}>
                {canTo.length === 0 ? <p className="flex items-center gap-2 font-semibold"><CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />Đã tô {mucTo.map((m) => m.ten.toLowerCase()).join(" và ")}. Em soát lại cho khớp với số ở trên.</p> : (
                  <>
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="font-bold">Tô {mucTo.map((m) => m.ten.toLowerCase()).join(" và ")} vào phiếu trước khi làm bài</p>
                      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">{mucTo.map((m) => <li key={m.sec}>{m.ten}: <b className={m.tt === "ok" ? "text-emerald-800" : m.tt === "wrong" ? "text-rose-800" : ""}>{TRANG_THAI[m.tt]}</b></li>)}</ul>
                    </div>
                    <button type="button" onClick={denSo} className="min-h-11 rounded-xl bg-amber-900 px-4 font-bold text-white transition-colors hover:bg-amber-950">Tô trên phiếu</button>
                    {/* Dành cho người dùng bàn phím hoặc trình đọc màn hình: hiện ra khi Tab tới. */}
                    {mucTo.map((m) => <label key={m.sec} className="sr-only focus-within:not-sr-only">{m.ten}, gõ số để tô <input inputMode="numeric" autoComplete="off" value={m.gia} maxLength={m.cot} onChange={(e) => m.ghi(e.target.value.replace(/\D/g, ""))} className="min-h-11 w-32 rounded-lg border border-amber-800 bg-white px-2 font-mono" /></label>)}
                  </>
                )}
              </div>
            )}
            {!dau && <p role="status" className="py-10 text-center">Đang mở đề…</p>}
            {dau && phan.map((p) => p.cau.length > 0 && (
              <section key={p.type} data-phan={p.sec} className="mt-8">
                <div className={`mb-2 border-l-4 pl-3 ${p.mau}`}><h2 className="font-bold">{p.ten}</h2>
                <p className="italic text-gray-700">{p.ghi}</p></div>
                {p.cau.map((c, i) => (
                  <CauDe key={`${c.id}-${dau.dot}`} cau={c} muc={dau.goi.muc[`${c.type}-${i + 1}`]} onMuc={onMuc} onNet={onNet} boNet={boNet[`${c.type}-${i + 1}`]} so={i + 1} p1={de.p1[i + 1]} p2={de.p2[i + 1]} p3={de.p3[i + 1]} butNhap={butNhap}
                    onP1={deP1} onP2={deP2} onP3={deP3} onNhac={setNhac} />
                ))}
              </section>
            ))}
            {dau && <p className="mt-8 text-center font-bold">HẾT</p>}
          </div>
        </div>

        {haiCot && (
          <>
            <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Đổi bề rộng phiếu" onKeyDown={phimCo} onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={doiCo}
              className="group grid w-3 shrink-0 cursor-col-resize touch-none place-items-center border-x border-gray-200 bg-gray-50 transition-colors hover:bg-brand-100"><span className="h-10 w-1 rounded-full bg-gray-400 group-hover:bg-brand-600" /></div>
            <aside aria-label="Phiếu trả lời" className="min-w-0 shrink-0" style={{ width: tiLe !== null ? `${tiLe}%` : `min(44%, calc((100dvh - 7rem) * ${MAU[mau].ratio}))` }}>{phieuNode}</aside>
          </>
        )}
        {haiCot === false && moPhieu && (
          <aside aria-label="Phiếu trả lời" className={`to-phieu-len absolute z-10 flex flex-col overflow-hidden border-gray-300 bg-white shadow-[0_-8px_30px_rgba(15,23,42,.25)] ${ngang ? "inset-y-0 right-0 w-[52%] border-l" : `inset-x-0 bottom-0 rounded-t-2xl border-t ${dangToSo ? "h-[56dvh]" : "h-[50dvh]"}`}`}>
            <div className="min-h-0 flex-1">{phieuNode}</div>
          </aside>
        )}
        {nhac && <p role="status" className="absolute inset-x-4 top-3 z-20 mx-auto max-w-md rounded-xl bg-gray-900 px-4 py-3 text-center text-sm font-semibold text-white">{nhac}</p>}
      </div>
      {haiCot === false && !ngang && (
        <div className="z-20 flex shrink-0 items-center gap-1 border-t border-gray-300 bg-white px-2 pb-[max(.25rem,env(safe-area-inset-bottom))] pt-1">{thanh}</div>
      )}
    </div>
  );
}
