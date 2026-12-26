"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";

interface TikzRendererProps {
  code: string;
  caption?: string;
}

/**
 * TikzRenderer — iframe/srcDoc strategy
 * ─────────────────────────────────────────────────────────────────────────────
 * Injects a self-contained HTML page into an iframe so TikZJax runs inside its
 * own DOM with its own DOMContentLoaded event, completely isolated from React.
 * No MutationObserver conflicts, no React lifecycle interference.
 *
 * Wrapped in React.memo so it NEVER re-renders when a parent re-renders due to
 * an answer state change — only re-renders if the TikZ `code` itself changes.
 * This prevents TikZJax (WebAssembly, ~50–100 MB heap) from being torn down
 * and re-allocated on every answer click, which was the primary OOM cause on
 * mobile Safari / Chrome.
 *
 * Auto-resize: after the iframe loads, a postMessage from inside fires once
 * TikZJax has replaced the <script> with an <svg>, then we read the true height.
 */
const TikzRenderer = memo(function TikzRenderer({ code, caption }: TikzRendererProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // Quá lâu chưa vẽ xong: nói rõ và cho thử lại, thay vì để một ô trắng.
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // useMemo ensures the string is only rebuilt when `code` actually changes.
  // Without this, every parent render produces a new string reference, causing
  // React to re-set srcDoc on the iframe, triggering a full reload of TikZJax.
  const htmlContent = useMemo(() => `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" type="text/css" href="https://tikzjax.com/v1/fonts.css">
  <script src="https://tikzjax.com/v1/tikzjax.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      background: transparent;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100%;
      width: 100%;
      overflow: hidden;
    }
    svg {
      display: block;
      max-width: 100%;
      max-height: min(40vh, 360px);
      width: auto;
      height: auto;
    }
  </style>
  <script>
    // Once TikZJax finishes it replaces <script type="text/tikz"> with <svg>.
    // Watch for that insertion, then tell the parent iframe the real height.
    document.addEventListener('DOMContentLoaded', function () {
      var observer = new MutationObserver(function () {
        var svg = document.querySelector('svg');
        if (svg) {
          observer.disconnect();
          // Small delay to let SVG finish painting before measuring
          setTimeout(function () {
            window.parent.postMessage(
              { type: 'tikz-height', height: Math.min(document.body.scrollHeight, window.innerHeight * 0.4, 376) },
              '*'
            );
          }, 100);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
  </script>
</head>
<body>
  <script type="text/tikz">${code}</script>
</body>
</html>`, [code]);

  // Listen for the height message from the iframe
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 12_000);
    function onMessage(e: MessageEvent) {
      if (
        // Mỗi khung chỉ nghe hình của chính nó; trang xem lại có nhiều hình cùng lúc.
        e.source === iframeRef.current?.contentWindow &&
        e.data?.type === "tikz-height" &&
        typeof e.data.height === "number" &&
        e.data.height > 0 &&
        iframeRef.current
      ) {
        iframeRef.current.style.height = `${e.data.height + 16}px`;
        window.clearTimeout(timer);
        setSlow(false);
      }
    }
    window.addEventListener("message", onMessage);
    return () => { window.clearTimeout(timer); window.removeEventListener("message", onMessage); };
  }, [attempt]);

  return (
    <div className="exam-tikz-frame flex w-full flex-col items-center gap-2">
      <iframe
        key={attempt}
        ref={iframeRef}
        srcDoc={htmlContent}
        style={{ border: "none" }}
        width="100%"
        height="220px"
        scrolling="no"
        title="TikZ figure"
      />
      {slow && (
        <p role="status" className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-gray-700">
          Hình chưa vẽ xong.
          <button type="button" onClick={() => { setSlow(false); setAttempt((value) => value + 1); }} className="min-h-11 px-2 font-semibold text-indigo-700 underline underline-offset-4">Tải lại hình</button>
        </p>
      )}
      {caption && (
        <p className="text-xs text-gray-500 italic text-center">{caption}</p>
      )}
    </div>
  );
});

export default TikzRenderer;
