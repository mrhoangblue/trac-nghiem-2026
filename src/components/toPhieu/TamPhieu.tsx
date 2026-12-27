"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { oDaTo, type BaiLam, type MauPhieu, type O, type Pt } from "@/lib/toPhieu/logic";

export interface CauDangLam { sec: "P1" | "P2" | "P3"; so: number; luc: number; /** Chỉ cuộn tới, không tô sáng. */ im?: boolean }

interface Props {
  mau: MauPhieu;
  hinh: string;
  bai: BaiLam;
  counts: number[];
  /** Mã đề và số báo danh em đã tô, theo cột; ô chưa tô là dấu cách. */
  maDe: string;
  sbd: string;
  /** Phần đầu phiếu còn phải tô: viền sáng cho em thấy chỗ. */
  canTo: Array<"SBD" | "MaDe">;
  dangLam: CauDangLam | null;
  /** Popup trên máy nhỏ: mở thẳng ở mức phóng đủ to để chạm bằng ngón tay. */
  nho: boolean;
  onTo: (o: O) => void;
  /** Nút phần ở ngoài phiếu (máy nhỏ) yêu cầu xem một phần; sec null là cả tờ. */
  xem: { sec: string | null; luc: number } | null;
  /** Chạm vào số câu trên phiếu: đưa đề tới câu đó. */
  onToiCau: (sec: "P1" | "P2" | "P3", so: number) => void;
}

const PHAN = [["P1", "Phần I"], ["P2", "Phần II"], ["P3", "Phần III"]] as const;
/** Khoảng cách hai hàng ô tối thiểu (px) để ngón tay chạm trúng. */
const HANG_TOI_THIEU = 27;

const soCau = ([sec, key]: O) => (sec === "P1" ? Number(key) : sec === "P2" ? Number(key.slice(0, -1)) : Number(key.split("c")[0]));

function TamPhieu({ mau, hinh, bai, counts, maDe, sbd, canTo, dangLam, nho, onTo, xem, onToiCau }: Props) {
  const khung = useRef<HTMLDivElement>(null);
  const to = useRef<HTMLDivElement>(null);
  const [rong, setRong] = useState(0);
  const [phong, setPhong] = useState(1);
  const [net, setNet] = useState<{ o: O; pts: Pt[] } | null>(null);
  const [daTai, setDaTai] = useState<string | null>(null);
  const boQuaClick = useRef(false);

  const oTraLoi = useMemo(
    () => mau.bubbles.filter((o) => o[0].startsWith("P") && soCau(o) <= counts[Number(o[0][1]) - 1]),
    [mau, counts],
  );
  const oSo = useMemo(() => mau.bubbles.filter((o) => o[0] === "SBD" || o[0] === "MaDe"), [mau]);
  const oBam = useMemo(() => [...oSo, ...oTraLoi], [oSo, oTraLoi]);
  const oThua = useMemo(() => mau.bubbles.filter((o) => o[0].startsWith("P") && soCau(o) > counts[Number(o[0][1]) - 1]), [mau, counts]);
  const oSoDaTo = useMemo(() => oSo.filter(([sec, key, lab]) => {
    const so = sec === "MaDe" ? maDe : sec === "SBD" ? sbd : "";
    return so[Number(key.slice(1))] === lab;
  }), [oSo, maDe, sbd]);

  /** Mức phóng riêng từng phần để hai hàng ô cách nhau vừa đủ cho ngón tay (hàng Phần III vốn thưa hơn). */
  const phongTay = useMemo(() => {
    const tinh = (sec: string) => {
      const cot = [...new Set(oTraLoi.filter((o) => o[0] === sec).map((o) => o[4]))].sort((a, b) => a - b);
      const buoc = Math.min(...cot.slice(1).map((y, i) => y - cot[i]).filter((d) => d > 0.004));
      return rong && Number.isFinite(buoc) ? Math.max(1, (HANG_TOI_THIEU * mau.ratio) / buoc / rong) : 1;
    };
    // Số báo danh, mã đề: các cột còn sát nhau hơn các hàng nên phải tính theo cả hai chiều.
    const tinhSo = (sec: string) => {
      const os = oSo.filter((o) => o[0] === sec);
      const buoc = (i: 3 | 4) => { const ds = [...new Set(os.map((o) => o[i]))].sort((a, b) => a - b); return Math.min(...ds.slice(1).map((v, k) => v - ds[k]).filter((d) => d > 0.004)); };
      return rong ? Math.min(6, Math.max(1, (HANG_TOI_THIEU * mau.ratio) / buoc(4) / rong, HANG_TOI_THIEU / buoc(3) / rong)) : 1;
    };
    return { P1: tinh("P1"), P2: tinh("P2"), P3: tinh("P3"), SBD: tinhSo("SBD"), MaDe: tinhSo("MaDe") } as Record<string, number>;
  }, [oSo, oTraLoi, rong, mau.ratio]);

  useEffect(() => {
    const el = khung.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRong(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Cuộn tờ phiếu tới một nhóm ô; đặt sau khi khung đã đổi cỡ. */
  const denCho = useRef<{ os: O[]; mem: boolean } | null>(null);
  const cuonToi = useCallback(() => {
    const el = khung.current, dich = denCho.current;
    if (!el || !dich?.os.length || !to.current) return;
    denCho.current = null;
    const W = to.current.clientWidth, H = to.current.clientHeight;
    const xs = dich.os.map((o) => o[3] * W), ys = dich.os.map((o) => o[4] * H);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 60, Math.max(...xs) + 20, Math.min(...ys) - (dich.os[0][0] === "P3" ? 56 : dich.os[0][0].startsWith("P") ? 44 : 76), Math.max(...ys) + 24];
    if (dich.mem && x0 >= el.scrollLeft && x1 <= el.scrollLeft + el.clientWidth && y0 >= el.scrollTop && y1 <= el.scrollTop + el.clientHeight) return;
    const vua = x1 - x0 <= el.clientWidth;
    el.scrollTo({ left: vua ? (x0 + x1 - el.clientWidth) / 2 : x0, top: y1 - y0 <= el.clientHeight ? (y0 + y1 - el.clientHeight) / 2 : y0, behavior: dich.mem ? "smooth" : "auto" });
  }, []);
  useLayoutEffect(cuonToi, [phong, rong, cuonToi]);

  const xemPhan = (sec: string | null) => {
    if (!sec) {
      // Về đầu tờ phiếu, nơi có số báo danh và mã đề.
      denCho.current = null;
      setPhong(1);
      khung.current?.scrollTo({ left: 0, top: 0 });
      return;
    }
    denCho.current = { os: oBam.filter((o) => o[0] === sec), mem: false };
    if (phong === phongTay[sec]) cuonToi(); else setPhong(phongTay[sec]);
  };

  const xemRef = useRef(xemPhan);
  useEffect(() => { xemRef.current = xemPhan; });
  useEffect(() => { if (xem) xemRef.current(xem.sec); }, [xem]);

  /** Vùng nhãn của từng câu: số câu bên trái hàng (Phần I), dòng "Câu n" phía trên (Phần II, III). */
  const nhanCau = useMemo(() => {
    const nhom = new Map<string, O[]>();
    for (const o of oTraLoi) { const k = `${o[0]}-${soCau(o)}`; nhom.set(k, [...(nhom.get(k) ?? []), o]); }
    return [...nhom.values()].map((os) => ({ sec: os[0][0] as "P1" | "P2" | "P3", so: soCau(os[0]), x0: Math.min(...os.map((o) => o[3])), x1: Math.max(...os.map((o) => o[3])), y0: Math.min(...os.map((o) => o[4])), r: os[0][5] }));
  }, [oTraLoi]);
  const timNhan = (e: { clientX: number; clientY: number }) => {
    const b = to.current!.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height, ti = mau.ratio;
    return nhanCau.find((n) => n.sec === "P1"
      ? x > n.x0 - n.r * 5.5 && x < n.x0 - n.r * 1.2 && Math.abs(y - n.y0) < n.r * 1.5 * ti
      : x > n.x0 - n.r * 3 && x < n.x1 + n.r * 2 && y < n.y0 - n.r * 1.3 * ti && y > n.y0 - n.r * 7 * ti);
  };

  // Mở popup trên máy nhỏ: vào thẳng câu đang làm (hoặc Phần I) ở mức phóng cho ngón tay.
  const daMo = useRef(false);
  useEffect(() => {
    if (daMo.current || !nho || !rong) return;
    daMo.current = true;
    // Mới vào bài thì tới chỗ số báo danh, mã đề trước, như khi nhận phiếu trong phòng thi.
    const cau = xem ? null : dangLam;
    const sec = xem?.sec ?? cau?.sec ?? canTo[0] ?? "P1";
    denCho.current = { os: oBam.filter((o) => o[0] === sec && (!cau || soCau(o) === cau.so)), mem: false };
    setPhong(phongTay[sec]);
  }, [nho, rong, phongTay, oBam, dangLam, xem, canTo]);

  // Vừa khoanh trên đề: đưa phiếu tới đúng câu đó.
  useEffect(() => {
    if (!dangLam || !daMo.current && nho) return;
    denCho.current = { os: oTraLoi.filter((o) => o[0] === dangLam.sec && soCau(o) === dangLam.so), mem: true };
    cuonToi();
  }, [dangLam, oTraLoi, cuonToi, nho]);

  const timO = (e: { clientX: number; clientY: number }): { o: O; p: Pt } | null => {
    const r = to.current!.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let hay: O | null = null, gan = Infinity;
    for (const o of oBam) {
      const d = Math.hypot(o[3] * r.width - x, o[4] * r.height - y);
      if (d < gan) { gan = d; hay = o; }
    }
    // Chỉ nhận khi chạm trong hoặc sát mép ô, không nhận khi chạm vào chỗ trống xa.
    return hay && gan <= Math.max(hay[5] * r.width * 1.9, 9) ? { o: hay, p: [x, y] } : null;
  };

  const ganNhat = (e: { clientX: number; clientY: number }): O | null => {
    const r = to.current!.getBoundingClientRect();
    const xa = (o: O) => Math.hypot(o[3] * r.width - (e.clientX - r.left), o[4] * r.height - (e.clientY - r.top));
    const o = oBam.reduce<O | null>((hay, o) => (!hay || xa(o) < xa(hay) ? o : hay), null);
    return o && xa(o) < 40 ? o : null;
  };

  const W = rong * phong;
  const H = W / mau.ratio;
  const nhanh = "min-h-11 min-w-11 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900";
  /** Khung bao quanh cụm số báo danh hoặc mã đề còn phải tô. */
  const khungSo = canTo.map((sec) => {
    const os = oSo.filter((o) => o[0] === sec), le = os[0] ? os[0][5] * 2.1 : 0;
    const xs = os.map((o) => o[3]), ys = os.map((o) => o[4]);
    return { sec, x: (Math.min(...xs) - le) * W, y: (Math.min(...ys) - le * mau.ratio) * H, w: (Math.max(...xs) - Math.min(...xs) + 2 * le) * W, h: (Math.max(...ys) - Math.min(...ys) + 2 * le * mau.ratio) * H };
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      {!nho && <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-gray-200 bg-white px-2 py-1">
        <button type="button" className={nhanh} onClick={() => xemPhan(null)}>Cả tờ</button>
        <button type="button" className={nhanh} onClick={() => xemPhan(canTo[0] ?? "SBD")}>SBD, mã đề</button>
        {PHAN.map(([sec, ten], i) => counts[i] > 0 && <button key={sec} type="button" className={nhanh} onClick={() => xemPhan(sec)}>{ten}</button>)}
        <span className="ml-auto flex">
          <button type="button" aria-label="Thu nhỏ phiếu" className={nhanh} onClick={() => setPhong((p) => Math.max(1, p / 1.25))}><Minus size={18} className="mx-auto" /></button>
          <button type="button" aria-label="Phóng to phiếu" className={nhanh} onClick={() => setPhong((p) => Math.min(5, p * 1.25))}><Plus size={18} className="mx-auto" /></button>
        </span>
      </div>}
      <div ref={khung} className="min-h-0 flex-1 overflow-auto overscroll-contain bg-slate-100">
        <div
          ref={to}
          data-phieu
          className="relative select-none bg-white [-webkit-user-select:none]"
          style={{ width: W || "100%", height: H || undefined }}
          // Chuột và bút: đè xuống là tô. Ngón tay: chạm để tô, vuốt để cuộn phiếu.
          onPointerDown={(e) => {
            if (e.pointerType === "touch" || e.button !== 0) return;
            const t = timO(e);
            if (!t) return;
            boQuaClick.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setNet({ o: t.o, pts: [t.p] });
          }}
          onPointerMove={(e) => {
            if (!net) return;
            const r = e.currentTarget.getBoundingClientRect();
            const p: Pt = [e.clientX - r.left, e.clientY - r.top];
            setNet((n) => n && { ...n, pts: [...n.pts, p] });
          }}
          onPointerUp={() => { if (net) { onTo(net.o); setNet(null); } }}
          onPointerCancel={() => setNet(null)}
          onClick={(e) => {
            if (boQuaClick.current) { boQuaClick.current = false; return; }
            const t = timO(e);
            // Ngón tay chạm lúc phiếu còn nhỏ: phóng to chỗ đó trước, tránh tô nhầm hàng bên cạnh.
            if ((e.nativeEvent as PointerEvent).pointerType === "touch" && phong < Math.min(phongTay.P1, phongTay.P2, phongTay.P3) * 0.7) {
              const gan = t?.o ?? ganNhat(e);
              if (!gan) return;
              denCho.current = { os: oBam.filter((o) => o[0] === gan[0] && soCau(o) === soCau(gan)), mem: false };
              setPhong(phongTay[gan[0]]);
              return;
            }
            if (t) { onTo(t.o); return; }
            const n = timNhan(e);
            if (n) onToiCau(n.sec, n.so);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={hinh} ref={(el) => { if (el?.complete && el.naturalWidth && daTai !== hinh) setDaTai(hinh); }} onLoad={() => setDaTai(hinh)} alt="Phiếu trả lời trắc nghiệm" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
          {daTai !== hinh && <p role="status" className="sticky left-0 top-0 w-fit p-6 text-sm text-gray-700">Đang tải phiếu…</p>}
          {W > 0 && daTai === hinh && (
            <svg className="pointer-events-none absolute inset-0" width={W} height={H} aria-hidden="true">
              {khungSo.map((k) => <rect key={k.sec} data-can-to={k.sec} x={k.x} y={k.y} width={k.w} height={k.h} rx={8} className="to-phieu-can fill-amber-300/15 stroke-amber-500" strokeWidth={2.5} />)}
              {oThua.map((o) => <circle key={o[1] + o[2]} cx={o[3] * W} cy={o[4] * H} r={o[5] * W * 1.25} className="fill-white/75" />)}
              {dangLam && !dangLam.im && oTraLoi.filter((o) => o[0] === dangLam.sec && soCau(o) === dangLam.so).map((o) => (
                <circle key={`${dangLam.luc}${o[1]}${o[2]}`} cx={o[3] * W} cy={o[4] * H} r={o[5] * W * 1.5} className="to-phieu-sang fill-amber-300" />
              ))}
              {[...oSoDaTo, ...oTraLoi.filter((o) => oDaTo(bai, o))].map((o) => (
                <circle key={o[0] + o[1] + o[2]} data-to={`${o[0]}-${o[1]}-${o[2]}`} cx={o[3] * W} cy={o[4] * H} r={o[5] * W * 1.04} className="to-phieu-to fill-[#26262e]" />
              ))}
              {mau.bubbles.filter((o) => (o[0] === "MaDe" || o[0] === "SBD") && o[2] === "0").map((o) => (
                <text key={o[0] + o[1]} x={o[3] * W} y={(o[4] - (mau.ratio > 1 ? 0.028 : 0.0185)) * H} textAnchor="middle" fontSize={W * (mau.ratio > 1 ? 0.0155 : 0.016)} className="fill-blue-800 font-bold">{(o[0] === "SBD" ? sbd : maDe)[Number(o[1].slice(1))]}</text>
              ))}
              {net && (
                <g clipPath="url(#o-dang-to)">
                  <clipPath id="o-dang-to"><circle cx={net.o[3] * W} cy={net.o[4] * H} r={net.o[5] * W * 1.1} /></clipPath>
                  <polyline points={net.pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#26262e" strokeWidth={Math.max(2.5, net.o[5] * W * 0.6)} strokeLinecap="round" strokeLinejoin="round" />
                </g>
              )}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

export default memo(TamPhieu);
