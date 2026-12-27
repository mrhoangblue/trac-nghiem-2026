"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { processLatexText } from "@/utils/textProcessor";
import { chuoiThanhO, laVuotDoc, nhanNet, oThanhChuoi, type Pt } from "@/lib/toPhieu/logic";
import type { MucCau } from "@/lib/toPhieu/mucNhap";
import { duongMuc, vongKhoanh } from "./NetMuc";
import type { ParsedQuestion } from "@/utils/latexParser";
import TikzRenderer from "@/components/TikzRenderer";

/** Phần của câu hỏi mà màn thi giấy dùng tới. */
export type CauHoi = Pick<ParsedQuestion, "id" | "type" | "questionText" | "options" | "tikzCode" | "tikzImageUrl" | "imageUrls">;

interface Props {
  cau: CauHoi;
  so: number;
  /** Phần I: số thứ tự phương án. Phần II: 4 ý. Phần III: 4 ô. */
  p1?: number;
  p2?: (boolean | null)[];
  p3?: string[];
  butNhap?: boolean;
  /** Xem lại: chỉ hiện nét, không vẽ được. */
  chiXem?: boolean;
  onP1?: (so: number, v: number | null) => void;
  onP2?: (so: number, y: number, v: boolean | null) => void;
  onP3?: (so: number, cot: string[]) => void;
  onNhac?: (text: string) => void;
  /** Mực đã lưu của câu này, và báo lại mỗi khi mực đổi. */
  muc?: MucCau;
  onMuc?: (cau: string, muc: MucCau) => void;
  /** Vừa thêm một nét nháp (true) hoặc xoá hết nháp của câu (false), để nút Hoàn tác biết. */
  onNet?: (cau: string, them: boolean) => void;
  /** Đổi giá trị là bỏ nét nháp cuối cùng của câu này. */
  boNet?: number;
}

const KHONG_CO: string[] = [];

/** Bút cảm ứng vừa chạm: bỏ qua ngón tay/cạnh bàn tay tì lên màn hình trong 1 giây. */
let butGanNhat = 0;

function soCot(options: string[]): string {
  const dai = Math.max(0, ...options.map((o) => o.replace(/\\[a-zA-Z]+/g, "").replace(/[{}$^_\\\s]/g, "").length));
  if (dai <= 7) return "grid-cols-2 @lg:grid-cols-4";
  if (dai <= 24) return "grid-cols-1 @md:grid-cols-2";
  return "grid-cols-1";
}

function ChuKhoanh({ chu, chon, net, hat }: { chu: string; chon: boolean; net?: Pt[]; hat: number }) {
  return (
    <span data-dich className="relative grid h-12 w-12 shrink-0 touch-none place-items-center font-bold text-gray-900">
      {chu}
      {chon && (
        <svg aria-hidden="true" viewBox="-24 -24 48 48" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          <path d={duongMuc(net ?? vongKhoanh(hat))} className="fill-blue-700" />
        </svg>
      )}
    </span>
  );
}

/** Hình của câu. Chừa sẵn chỗ khi đang tải để phương án không nhảy lúc em đang khoanh. */
function Hinh({ src, alt }: { src: string; alt: string }) {
  const [co, setCo] = useState<[number, number] | null>(null);
  const doCo = (el: HTMLImageElement | null) => {
    if (!co && el?.complete && el.naturalWidth) setCo([el.naturalWidth, el.naturalHeight]);
  };
  // Hình TikZ dạng SVG tính theo cỡ in nên phóng 1,5 lần cho dễ nhìn; ảnh chụp giữ cỡ gốc.
  const phong = /\.svg(\?|$)/i.test(src) ? 1.5 : 1;
  return (
    <span className="my-3 block" style={co ? undefined : { minHeight: "12rem" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={doCo} src={src} alt={alt} draggable={false} onLoad={(e) => doCo(e.currentTarget)} className="mx-auto block h-auto max-h-64 max-w-full"
        style={co ? { width: `min(100%, ${Math.round(Math.min(co[0] * phong, (300 * co[0]) / co[1]))}px)`, maxHeight: "none", aspectRatio: `${co[0]} / ${co[1]}` } : undefined} />
    </span>
  );
}

function CauDe({ cau, so, p1, p2, p3, butNhap = false, chiXem = false, onP1, onP2, onP3, onNhac, muc, onMuc, onNet, boNet = 0 }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [net, setNet] = useState<Pt[] | null>(null);
  const dang = useRef<{ id: number; pts: Pt[]; ve: boolean; dich: Element | null; /** Ngón tay, không ở chế độ viết nháp. */ ngon: boolean; cuon: { y: number; v: number; luc: number } | null } | null>(null);
  /** Nháp lưu theo tỉ lệ bề rộng câu hỏi để xoay máy vẫn gần đúng chỗ. */
  const [nhap, setNhap] = useState<Pt[][]>(muc?.nhap ?? []);
  const [rong, setRong] = useState(0);
  const [vong, setVong] = useState<Record<number, Pt[]>>(muc?.vong ?? {});
  const [chu3, setChu3] = useState<string | null>(null);
  const [daBo, setDaBo] = useState(boNet);
  if (boNet !== daBo) { setDaBo(boNet); setNhap(nhap.slice(0, -1)); }

  // Chỉ báo khi nét thật sự đổi so với lần báo trước: báo lúc vừa hiện sẽ ghi đè bản lưu bằng bản trống.
  const daBao = useRef({ vong, nhap });
  useEffect(() => {
    const el = ref.current;
    if (!el || (daBao.current.vong === vong && daBao.current.nhap === nhap)) return;
    daBao.current = { vong, nhap };
    onMuc?.(`${cau.type}-${so}`, { vong, nhap, co: [el.clientWidth, Number.parseFloat(getComputedStyle(el).fontSize)] });
  }, [vong, nhap, cau.type, so, onMuc]);

  const de = useMemo(() => processLatexText(cau.questionText), [cau.questionText]);
  const options = cau.options ?? KHONG_CO;
  const pa = useMemo(() => options.map((o) => processLatexText(o)), [options]);
  const mucNhap = useMemo(() => nhap.map((n) => duongMuc(n.map(([x, y]) => [x * rong, y * rong] as Pt), 2)), [nhap, rong]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRong(el.clientWidth));
    ro.observe(el);
    // Safari cuộn trang cả khi dùng Apple Pencil: chặn riêng bút, ngón tay vẫn cuộn.
    const chan = (e: TouchEvent) => {
      const but = (e.touches[0] as Touch & { touchType?: string } | undefined)?.touchType === "stylus";
      if ((but || performance.now() - butGanNhat < 60) && !(e.target as Element).closest("input,button")) e.preventDefault();
    };
    el.addEventListener("touchstart", chan, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener("touchstart", chan); };
  }, []);

  /** Đích thứ i (Phần I: A–D; Phần II: a-Đ, a-S, b-Đ…) đang được chọn không? */
  const dangChon = (i: number) => cau.type === "true_false" ? p2?.[i >> 1] === (i % 2 === 0) : p1 === i;
  const chon = (i: number, v: boolean, netVe?: Pt[]) => {
    setVong((cu) => { const moi = { ...cu }; if (v && netVe) moi[i] = netVe; else delete moi[i]; return moi; });
    if (cau.type === "true_false") onP2?.(so, i >> 1, v ? i % 2 === 0 : null);
    else onP1?.(so, v ? i : null);
  };

  const viTri = (e: { clientX: number; clientY: number }): Pt => {
    const r = ref.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const xuong = (e: React.PointerEvent) => {
    if (chiXem || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    const t = e.target as Element;
    if (t.closest("input,button,label")) return;
    if (e.pointerType === "pen") butGanNhat = performance.now();
    else if (e.pointerType === "touch" && performance.now() - butGanNhat < 1000) return;
    const ve = e.pointerType !== "touch" || butNhap || !!t.closest("[data-dich]");
    dang.current = { id: e.pointerId, pts: [viTri(e)], ve, dich: t.closest("[data-chon]"), ngon: e.pointerType === "touch" && !butNhap, cuon: null };
    if (ve) ref.current!.setPointerCapture(e.pointerId);
  };
  const keo = (e: React.PointerEvent) => {
    const d = dang.current;
    if (!d || d.id !== e.pointerId) return;
    if (e.pointerType === "pen") butGanNhat = performance.now();
    if (d.cuon) {
      const luc = performance.now(), dy = d.cuon.y - e.clientY;
      ref.current!.closest("[data-de]")?.scrollBy(0, dy);
      d.cuon = { y: e.clientY, v: dy / Math.max(1, luc - d.cuon.luc), luc };
      return;
    }
    const them = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const p of them.length ? them : [e.nativeEvent]) d.pts.push(viTri(p));
    if (d.ve && d.ngon && laVuotDoc(d.pts)) {
      // Ngón tay đặt trúng chữ A/B/C/D rồi vuốt dọc: em muốn cuộn đề, không phải khoanh.
      const y0 = d.pts[0][1], y1 = d.pts[d.pts.length - 1][1];
      ref.current!.closest("[data-de]")?.scrollBy(0, y0 - y1);
      d.cuon = { y: e.clientY, v: 0, luc: performance.now() };
      setNet(null);
      return;
    }
    if (d.ve) setNet([...d.pts]);
  };
  const buong = (e: React.PointerEvent) => {
    const d = dang.current;
    if (!d || d.id !== e.pointerId) return;
    dang.current = null;
    setNet(null);
    if (d.cuon) {
      if (Math.abs(d.cuon.v) > 0.3 && performance.now() - d.cuon.luc < 80) ref.current!.closest("[data-de]")?.scrollBy({ top: d.cuon.v * 220, behavior: "smooth" });
      return;
    }
    const [x0, y0] = d.pts[0];
    const xa = Math.max(...d.pts.map(([x, y]) => Math.hypot(x - x0, y - y0)));
    if (xa < 7) {
      // Chạm nhẹ: khoanh cả phương án đang chạm; chạm lại thì bỏ.
      const i = d.dich ? Number(d.dich.getAttribute("data-chon")) : -1;
      if (i >= 0) chon(i, !dangChon(i));
      return;
    }
    if (!d.ve) return;
    const goc = ref.current!.getBoundingClientRect();
    const tam = Array.from(ref.current!.querySelectorAll("[data-dich]"), (el) => {
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2 - goc.left, r.top + r.height / 2 - goc.top] as Pt;
    });
    const kq = nhanNet(d.pts, tam);
    if (kq.kieu === "khoanh") chon(kq.dich, true, d.pts.map(([x, y]) => [x - tam[kq.dich][0], y - tam[kq.dich][1]] as Pt));
    else if (kq.kieu === "gach" && dangChon(kq.dich)) chon(kq.dich, false);
    else if (kq.kieu === "nhieu") onNhac?.(`Câu ${so}: vòng khoanh trùm hơn một phương án. Em khoanh lại gọn quanh một chữ nhé.`);
    else if (!d.ngon) { onNet?.(`${cau.type}-${so}`, true); setNhap((cu) => [...cu, d.pts.map(([x, y]) => [x / goc.width, y / goc.width] as Pt)]); }
  };
  const huy = () => { dang.current = null; setNet(null); };
  const phim = (i: number) => (e: React.KeyboardEvent) => {
    if (!chiXem && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); chon(i, !dangChon(i)); }
  };

  const giaTri3 = chu3 ?? oThanhChuoi(p3);
  const loi3 = chu3 !== null && chuoiThanhO(chu3) === null;

  return (
    <article ref={ref} data-cau={`${cau.type}-${so}`} onPointerDown={xuong} onPointerMove={keo} onPointerUp={buong} onPointerCancel={huy}
      className={`relative select-none py-3 [-webkit-touch-callout:none] [-webkit-user-select:none] ${butNhap ? "touch-none" : ""}`}>
      <div className="[&_img]:pointer-events-none">
        {/* Chừa góc phải cho nút xoá nháp trên điện thoại để nút không che chữ. Theo khung chứa, không theo màn hình, để xem lại ở máy khác vẫn xuống dòng y như cũ. */}
        <span aria-hidden="true" className="float-right h-7 w-7 @xl:hidden" />
        <b data-so className="mr-2">Câu {so}.</b>
        {de}
      </div>
      {cau.tikzImageUrl ? <Hinh src={cau.tikzImageUrl} alt={`Hình vẽ câu ${so}`} /> : cau.tikzCode ? <TikzRenderer code={cau.tikzCode} /> : null}
      {cau.imageUrls?.map((url, i) => <Hinh key={url + i} src={url} alt={`Hình minh họa ${i + 1} câu ${so}`} />)}

      {cau.type === "multiple_choice" && (
        <div role="radiogroup" aria-label={`Phương án câu ${so}`} className={`mt-1 grid gap-x-3 ${soCot(options)}`}>
          {pa.map((o, i) => (
            <div key={i} data-chon={i} role="radio" aria-checked={p1 === i} tabIndex={chiXem ? -1 : 0} onKeyDown={phim(i)}
              className="flex min-h-12 min-w-0 cursor-pointer items-center rounded-lg focus-visible:outline-2 focus-visible:outline-blue-700">
              <ChuKhoanh chu={`${"ABCD"[i]}.`} chon={p1 === i} net={vong[i]} hat={so * 4 + i} />
              <span className="min-w-0 overflow-x-auto overflow-y-hidden py-1">{o}</span>
            </div>
          ))}
        </div>
      )}

      {cau.type === "true_false" && (
        <div className="mt-1">
          {pa.map((o, i) => (
            <div key={i} role="radiogroup" aria-label={`Câu ${so} ý ${"abcd"[i]}`} className="flex items-center gap-2 border-b border-dotted border-gray-300 last:border-0">
              <span className="min-w-0 flex-1 py-2"><b className="mr-1.5">{"abcd"[i]})</b>{o}</span>
              {["Đ", "S"].map((chu, k) => {
                const n = i * 2 + k;
                return (
                  <span key={chu} data-chon={n} role="radio" aria-label={k ? "Sai" : "Đúng"} aria-checked={dangChon(n)} tabIndex={chiXem ? -1 : 0} onKeyDown={phim(n)}
                    className="cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-blue-700">
                    <ChuKhoanh chu={chu} chon={dangChon(n)} net={vong[n]} hat={so * 8 + n} />
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {cau.type === "short_answer" && (
        <div className="mt-2">
          <label className="flex items-baseline gap-2"><b>Trả lời:</b>
            <input value={giaTri3} readOnly={chiXem} inputMode="text" autoComplete="off" spellCheck={false} aria-invalid={loi3}
              onChange={(e) => {
                const s = e.target.value; const cot = chuoiThanhO(s);
                setChu3(s);
                if (cot) onP3?.(so, cot);
              }}
              onBlur={() => { if (!loi3) setChu3(null); }}
              className="min-h-11 w-40 border-b-2 border-dotted border-gray-500 bg-transparent px-2 text-lg font-semibold text-blue-700 outline-none focus:border-solid focus:border-blue-700" />
          </label>
          {loi3 && <p role="alert" className="mt-1 font-sans text-sm text-red-700">Phiếu chỉ có 4 cột: tối đa 4 ký tự, dấu trừ ở cột 1, dấu phẩy ở cột 2 hoặc 3. Số này chưa ghi được vào phiếu.</p>}
        </div>
      )}

      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {mucNhap.map((d, i) => <path key={i} d={d} className="fill-blue-800/80" />)}
        {net && <path d={duongMuc(net)} className="fill-blue-700" />}
      </svg>
      {nhap.length > 0 && !chiXem && (
        <button type="button" onClick={() => { setNhap([]); onNet?.(`${cau.type}-${so}`, false); }} aria-label={`Xoá nháp câu ${so}`} title="Xoá nháp câu này" className="absolute -right-4 top-1 grid h-11 w-11 place-items-center rounded-lg text-gray-600 hover:bg-gray-100 @xl:-right-11">
          <Eraser size={18} aria-hidden="true" />
        </button>
      )}
    </article>
  );
}

export default memo(CauDe);
