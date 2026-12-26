"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist/types/src/display/api";
import { loadPdfJs } from "@/lib/pdfjsLoader";
import { useHistoryLayer } from "@/lib/useHistoryLayer";
import { inkBounds, pageAtLine, textFit } from "@/utils/pdfView";
import { Download, ExternalLink, FileWarning, Loader2, Maximize2, Minimize2, Minus, Plus, RotateCcw, ScanLine } from "lucide-react";

const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

interface PageSize {
  width: number;
  height: number;
}

function PdfPage({
  pdf,
  pageNumber,
  size,
  width,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  size: PageSize;
  width: number;
}) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(pageNumber <= 2);
  const [rendered, setRendered] = useState(false);
  const height = Math.round((width * size.height) / size.width);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    const nearObserver = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setNear(true); },
      { rootMargin: "1200px 0px" },
    );
    nearObserver.observe(holder);
    return () => nearObserver.disconnect();
  }, []);

  useEffect(() => {
    if (!near || width <= 0) return;
    let cancelled = false;
    let task: RenderTask | null = null;
    void (async () => {
      const page = await pdf.getPage(pageNumber);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      const outputScale = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (width / size.width) * outputScale });
      const offscreen = document.createElement("canvas");
      offscreen.width = Math.floor(viewport.width);
      offscreen.height = Math.floor(viewport.height);
      task = page.render({ canvas: offscreen, viewport });
      try {
        await task.promise;
      } catch {
        return;
      }
      if (cancelled) return;
      // Vẽ xong mới thay ảnh để khi phóng to/thu nhỏ trang không bị nháy trắng.
      canvas.width = offscreen.width;
      canvas.height = offscreen.height;
      canvas.getContext("2d")?.drawImage(offscreen, 0, 0);
      setRendered(true);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, pdf, pageNumber, size.width, width]);

  return (
    <div
      ref={holderRef}
      data-page={pageNumber}
      className="relative mx-auto bg-white shadow-[0_1px_3px_rgb(16_24_40/.12),0_8px_24px_-12px_rgb(16_24_40/.25)]"
      style={{ width, height }}
    >
      <canvas ref={canvasRef} aria-label={`Trang ${pageNumber}`} className="block h-full w-full" />
      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-white text-xs font-semibold text-gray-400">
          <Loader2 size={18} aria-hidden="true" className="mr-2 animate-spin" />Trang {pageNumber}
        </div>
      )}
    </div>
  );
}

const PHONE_WIDTH = 640;
// Khung thấp hơn mức này là đang dựng trang, chưa phải chiều cao thật: đo lúc đó sẽ ra nhầm trang trước.
const MIN_FRAME_HEIGHT = 120;

/** Mép chữ chung của vài trang đầu, đo trên ảnh nhỏ. */
async function measureText(pdf: PDFDocumentProxy, sizes: PageSize[]): Promise<{ scale: number; offset: number }> {
  let left = 1;
  let right = 0;
  for (let index = 0; index < Math.min(4, sizes.length); index++) {
    const page = await pdf.getPage(index + 1);
    const viewport = page.getViewport({ scale: 240 / sizes[index].width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return { scale: 1, offset: 0 };
    await page.render({ canvas, viewport }).promise;
    const ink = inkBounds(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (ink) { left = Math.min(left, ink.left); right = Math.max(right, ink.right); }
  }
  return textFit(left, right);
}

export default function PdfViewer({ url, title, contained = false, floating = false, initialPage = 1, jump, onPage, onFailed }: {
  url: string;
  title: string;
  contained?: boolean;
  /** Công cụ là một thanh nhỏ nổi ở đáy tài liệu, ẩn khi cuộn xuống đọc. */
  floating?: boolean;
  /** Mở lại đúng trang đọc dở. */
  initialPage?: number;
  /** Bấm “Trang 3” trong hỏi đáp: `count` tăng mỗi lần bấm. */
  jump?: { at: number; count: number } | null;
  onPage?: (page: number) => void;
  onFailed?: (failed: boolean) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [failed, setFailed] = useState(false);
  const [frameWidth, setFrameWidth] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(ZOOM_STEPS.indexOf(1));
  const [currentPage, setCurrentPage] = useState(1);
  const [focusMode, openFocus, closeFocus] = useHistoryLayer();
  const [attempt, setAttempt] = useState(0);
  const [text, setText] = useState({ scale: 1, offset: 0 });
  const [toolsHidden, setToolsHidden] = useState(false);
  const [resumed, setResumed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    void (async () => {
      try {
        const { pdfjs, worker } = await loadPdfJs();
        loadingTask = pdfjs.getDocument({ url, worker });
        const loaded = await loadingTask.promise;
        const pageSizes = await Promise.all(
          Array.from({ length: loaded.numPages }, async (_, index) => {
            const page = await loaded.getPage(index + 1);
            const viewport = page.getViewport({ scale: 1 });
            return { width: viewport.width, height: viewport.height };
          }),
        );
        const fit = window.innerWidth < PHONE_WIDTH ? await measureText(loaded, pageSizes).catch(() => ({ scale: 1, offset: 0 })) : { scale: 1, offset: 0 };
        if (cancelled) return;
        setText(fit);
        setSizes(pageSizes);
        setPdf(loaded);
        onFailed?.(false);
      } catch (error) {
        console.error("PDF viewer failed:", error);
        if (!cancelled) { setFailed(true); onFailed?.(true); }
      }
    })();
    return () => {
      cancelled = true;
      void loadingTask?.destroy();
    };
  }, [attempt, onFailed, url]);

  useEffect(() => {
    // Đo khung cuộn (đã trừ thanh cuộn), không đo khung ngoài.
    const frame = scrollRef.current;
    if (!frame) return;
    let timer = 0;
    // Chưa đủ chiều cao thì chưa đo: cuộn tới trang đọc dở lúc này sẽ không có tác dụng.
    const measure = () => { if (!contained || frame.clientHeight >= MIN_FRAME_HEIGHT) setFrameWidth(frame.clientWidth); };
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => measure(), 120);
    });
    observer.observe(frame);
    measure();
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [contained, focusMode, failed]);

  useEffect(() => {
    if (!focusMode) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeFocus(); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [closeFocus, focusMode]);

  const zoom = ZOOM_STEPS[zoomIndex];
  const scrollsInside = contained || focusMode;
  const phone = frameWidth < PHONE_WIDTH;
  // Lề quanh trang: cùng một số cho phép tính bề rộng và cho khung, để trang không bị cắt mép phải.
  const pad = phone ? 0 : 24;
  const fit = phone ? text : { scale: 1, offset: 0 };
  const fitWidth = Math.max(frameWidth - pad * 2, 200) * fit.scale;
  const pageWidth = Math.round(Math.min(fitWidth, focusMode ? 1100 : 980) * zoom);

  // Chỗ đang đọc: trang và vị trí trong trang. Phóng to, xoay máy hay bật toàn màn hình đều quay về đúng đó.
  const anchor = useRef({ page: Math.max(1, initialPage), fraction: 0 });
  const layoutKey = useRef("");
  const lastTop = useRef(0);

  const measurePages = useCallback(() => {
    const container = scrollRef.current;
    if (!container || (scrollsInside && container.clientHeight < MIN_FRAME_HEIGHT)) return null;
    const view = scrollsInside ? container.getBoundingClientRect() : { top: 0, height: window.innerHeight };
    const pages = Array.from(container.querySelectorAll<HTMLElement>("[data-page]"), (page) => {
      const box = page.getBoundingClientRect();
      return { top: box.top - view.top, height: box.height };
    });
    return { container, pages, line: view.height / 3 };
  }, [scrollsInside]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!pdf || !container) return;
    const target: HTMLElement | Window = scrollsInside ? container : window;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const now = measurePages();
        if (!now?.pages.length) return;
        anchor.current = pageAtLine(now.pages, now.line);
        setCurrentPage(anchor.current.page);
        const top = scrollsInside ? container.scrollTop : window.scrollY;
        if (Math.abs(top - lastTop.current) > 12) {
          setToolsHidden(top > lastTop.current && top > 40);
          lastTop.current = top;
        }
      });
    };
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); target.removeEventListener("scroll", onScroll); };
  }, [measurePages, pdf, scrollsInside]);

  useEffect(() => { if (pdf) onPage?.(currentPage); }, [currentPage, onPage, pdf]);

  /** Cuộn riêng khung tài liệu, không kéo cả trang web theo. */
  const scrollToSpot = useCallback((page: number, fraction: number, smooth: boolean) => {
    const now = measurePages();
    const box = now?.pages[page - 1];
    if (!now || !box) return;
    const line = fraction > 0 ? now.line : scrollsInside ? 8 : 120;
    const by = box.top + box.height * fraction - line;
    (scrollsInside ? now.container : window).scrollBy({ top: by, behavior: smooth ? "smooth" : "instant" });
  }, [measurePages, scrollsInside]);

  useEffect(() => { if (pdf && jump) scrollToSpot(Math.min(jump.at, pdf.numPages), 0, true); }, [jump, pdf, scrollToSpot]);

  useLayoutEffect(() => {
    if (!pdf || frameWidth <= 0) return;
    const key = `${pageWidth}:${focusMode}`;
    const previous = layoutKey.current;
    layoutKey.current = key;
    if (previous === key) return;
    const container = scrollRef.current;
    if (container && zoom === 1) container.scrollLeft = fit.offset * pageWidth;
    const { page, fraction } = anchor.current;
    if (page > 1 || fraction > 0) {
      scrollToSpot(page, fraction, false);
    }
    if (!previous && page > 1) queueMicrotask(() => { setCurrentPage(page); setResumed(true); });
  }, [fit.offset, focusMode, frameWidth, pageWidth, pdf, scrollToSpot, zoom]);

  useEffect(() => {
    if (!resumed) return;
    const timer = window.setTimeout(() => setResumed(false), 7000);
    return () => window.clearTimeout(timer);
  }, [resumed]);

  if (failed) {
    return (
      <div role="alert" className="flex h-full min-h-72 flex-col items-center justify-center gap-4 bg-white px-6 text-center">
        <FileWarning size={40} aria-hidden="true" className="text-amber-700" />
        <div><p className="text-lg font-bold text-gray-900">Chưa mở được tài liệu</p><p className="mt-1 text-base text-gray-700">Kiểm tra mạng rồi thử lại.</p></div>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => { setFailed(false); setPdf(null); layoutKey.current = ""; setAttempt((value) => value + 1); }} className="edu-btn inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-gray-300 px-5 text-sm font-semibold text-gray-800"><ExternalLink size={16} aria-hidden="true" />Mở trong tab mới</a>
        </div>
      </div>
    );
  }

  const viewer = (
    <div
      ref={frameRef}
      className={focusMode
        ? "fixed inset-0 z-[70] flex flex-col bg-[#E9EBF3]"
        : `relative flex flex-col bg-[#E9EBF3] ${contained ? "h-full min-h-0" : ""}`}
      role={focusMode ? "dialog" : undefined}
      aria-modal={focusMode || undefined}
      aria-label={focusMode ? `Đọc toàn màn hình: ${title}` : undefined}
    >
      <div className={floating
        ? `absolute bottom-3 left-1/2 z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-1 rounded-2xl border border-gray-300 bg-white p-1 shadow-lg transition-opacity focus-within:opacity-100 ${toolsHidden ? "pointer-events-none opacity-0 focus-within:pointer-events-auto" : ""}`
        : `z-10 flex shrink-0 items-center gap-1.5 border-b border-gray-200 bg-white px-2 py-1.5 sm:gap-2 sm:px-3 ${scrollsInside ? "" : "sticky top-16"}`}>
        <div className="flex items-center rounded-xl bg-gray-100 p-0.5">
          <button type="button" aria-label="Thu nhỏ" disabled={zoomIndex === 0} onClick={() => setZoomIndex((index) => Math.max(0, index - 1))} className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-700 transition hover:bg-white disabled:opacity-30"><Minus size={16} aria-hidden="true" /></button>
          <button type="button" aria-label="Vừa khung" title="Vừa khung" onClick={() => setZoomIndex(ZOOM_STEPS.indexOf(1))} className="flex h-11 min-w-12 items-center justify-center rounded-lg px-1.5 font-display text-xs font-bold tabular-nums text-gray-700 transition hover:bg-white">{Math.round(zoom * 100)}%</button>
          <button type="button" aria-label="Phóng to" disabled={zoomIndex === ZOOM_STEPS.length - 1} onClick={() => setZoomIndex((index) => Math.min(ZOOM_STEPS.length - 1, index + 1))} className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-700 transition hover:bg-white disabled:opacity-30"><Plus size={16} aria-hidden="true" /></button>
        </div>
        {floating ? null : focusMode
          ? <span className="ml-1 hidden min-w-0 truncate font-display text-sm font-bold text-gray-800 md:block">{title}</span>
          : <span className="ml-1 hidden items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-gray-500 xl:inline-flex"><ScanLine size={14} aria-hidden="true" />Cuộn để đọc tiếp</span>}
        {!floating && <span className="flex-1" />}
        <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-500">
          <span className="sr-only">Đến trang</span>
          <select
            value={currentPage}
            onChange={(event) => scrollToSpot(Number(event.target.value), 0, true)}
            disabled={!pdf}
            className="h-11 rounded-lg border border-gray-200 bg-white px-2 font-display text-xs font-bold tabular-nums text-gray-800 outline-none focus:border-brand-400"
          >
            {sizes.map((_, index) => <option key={index} value={index + 1}>{floating ? `${index + 1} / ${sizes.length}` : `Trang ${index + 1}`}</option>)}
            {!pdf && <option value={1}>Trang 1</option>}
          </select>
          <span className={`hidden whitespace-nowrap tabular-nums ${floating ? "" : "sm:inline"}`}>/ {sizes.length || "…"}</span>
        </label>
        <a href={url} target="_blank" rel="noreferrer" download aria-label="Tải PDF" title="Tải PDF" className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 transition hover:bg-gray-100"><Download size={16} aria-hidden="true" /></a>
        <a href={url} target="_blank" rel="noreferrer" aria-label="Mở trong tab mới" title="Mở trong tab mới" className="hidden h-11 w-11 items-center justify-center rounded-lg text-gray-600 transition hover:bg-gray-100 sm:flex"><ExternalLink size={16} aria-hidden="true" /></a>
        <button
          type="button"
          onClick={focusMode ? closeFocus : openFocus}
          className="inline-flex h-11 min-w-11 justify-center shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white transition hover:bg-brand-700"
        >
          {focusMode ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
          <span className={`hidden ${floating ? "" : "sm:inline"}`}>{focusMode ? "Thoát toàn màn hình" : "Toàn màn hình"}</span>
          <span className={`sr-only ${floating ? "" : "sm:hidden"}`}>{focusMode ? "Thoát toàn màn hình" : "Toàn màn hình"}</span>
        </button>
      </div>

      <div
        ref={scrollRef}
        className={`relative ${scrollsInside ? "min-h-0 flex-1 overflow-auto overscroll-contain" : "overflow-x-auto"}`}
      >
        {!pdf ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 text-sm font-semibold text-gray-500">
            <Loader2 size={24} aria-hidden="true" className="animate-spin text-brand-500" />
            Đang mở tài liệu…
          </div>
        ) : (
          <div className="flex w-max min-w-full flex-col items-center gap-2 sm:gap-4" style={{ padding: phone ? "0 0 72px" : `16px ${pad}px 72px` }}>
            {sizes.map((size, index) => (
              <PdfPage key={index} pdf={pdf} pageNumber={index + 1} size={size} width={pageWidth} />
            ))}
            <p className="pb-2 pt-1 text-xs font-semibold text-gray-400">Hết tài liệu · {sizes.length} trang</p>
          </div>
        )}
      </div>
      {resumed && (
        <div role="status" className="absolute inset-x-0 top-3 z-10 mx-auto flex w-fit items-center gap-1 rounded-full bg-gray-900 pl-4 text-sm font-semibold text-white shadow-lg">
          Đọc tiếp từ trang {initialPage}
          <button type="button" onClick={() => { setResumed(false); scrollToSpot(1, 0, false); }} className="min-h-11 rounded-full px-4 font-semibold text-indigo-200 underline underline-offset-4">Về đầu</button>
        </div>
      )}
    </div>
  );

  // Portal ra body để lớp toàn màn hình không bị khối cha (backdrop-filter, overflow) giới hạn.
  return focusMode ? createPortal(viewer, document.body) : viewer;
}
