const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Điểm trên thang 10, cũ bên trái, mới bên phải. Cần từ hai điểm trở lên. */
export default function ScoreLine({ scores, label }: { scores: number[]; label: string }) {
  const at = (score: number, index: number) => ({ x: (index / (scores.length - 1)) * 100, y: 100 - Math.min(10, Math.max(0, score)) * 10 });
  const points = scores.map(at);
  const last = points[points.length - 1];
  return (
    <figure className="rounded-3xl border border-gray-200 bg-white p-4 sm:p-5">
      <figcaption className="text-sm font-semibold text-gray-900">{label}</figcaption>
      <div role="img" aria-label={`Từ cũ đến mới: ${scores.map(fmt).join("; ")}`} className="mt-3 grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2">
        <div aria-hidden="true" className="relative text-right text-xs tabular-nums text-gray-600">{[10, 5, 0].map((value) => <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - value * 10}%` }}>{value}</span>)}</div>
        <div className="relative my-2 mr-9 h-28">
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" fill="none">
            {[0, 50, 100].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="#EAECF0" vectorEffect="non-scaling-stroke" />)}
            <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} stroke="#4F46E5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((point, index) => <span key={index} aria-hidden="true" className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${index === points.length - 1 ? "h-4 w-4 bg-amber-500" : "h-3 w-3 bg-indigo-600"}`} style={{ left: `${point.x}%`, top: `${point.y}%` }} />)}
          <span aria-hidden="true" className="absolute left-full ml-3 -translate-y-1/2 font-display text-base font-extrabold tabular-nums text-gray-900" style={{ top: `${last.y}%` }}>{fmt(scores[scores.length - 1])}</span>
        </div>
      </div>
    </figure>
  );
}
