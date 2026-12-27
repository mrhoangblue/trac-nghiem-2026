import { COVER_TONES, coverOf, curvePath, curvePoint, type Curve } from "@/utils/mathCover";

/**
 * Nền đồ thị hàm số cho bìa lớp, chương, đề. Đặt trong khối `relative overflow-hidden`.
 * Có `progress` (0–1): phần đã học tô đậm và một chấm chạy dọc đồ thị.
 */
export default function MathCover({ seed, look, progress, place = "full" }: {
  seed: string;
  /** Chỉ định màu và đồ thị thay vì suy từ mã. */
  look?: { tone: number; curve: Curve };
  progress?: number;
  /** Chỗ vẽ đồ thị, để không chạy đè lên chữ: nửa phải, nửa trên, hoặc trọn bìa. */
  place?: "full" | "right" | "top";
}) {
  const { tone, curve } = look ?? coverOf(seed);
  const done = progress === undefined ? 0 : Math.min(1, Math.max(0, progress));
  // Sát mép thì lùi chấm dọc theo đường, để chấm không bị cắt mà vẫn nằm đúng trên đồ thị.
  const dot = curvePoint(curve, Math.min(0.96, Math.max(0.04, done)));
  const box = place === "right" ? "inset-y-0 right-0 h-full w-3/5 [mask-image:linear-gradient(to_right,transparent,#000_55%)]"
    : place === "top" ? "inset-x-0 top-0 h-3/5 w-full [mask-image:linear-gradient(to_right,rgb(0_0_0/.35),#000_60%)]" : "inset-0 h-full w-full";
  return (
    <span aria-hidden="true" className="absolute inset-0" style={{ backgroundColor: COVER_TONES[tone].bg }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="none" stroke="#fff" strokeOpacity=".1">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => <line key={`x${i}`} x1={i * 12.5} x2={i * 12.5} y1="0" y2="100" vectorEffect="non-scaling-stroke" />)}
        {[1, 2, 3].map((i) => <line key={`y${i}`} x1="0" x2="100" y1={i * 25} y2={i * 25} vectorEffect="non-scaling-stroke" />)}
      </svg>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={`absolute ${box}`} fill="none" strokeLinecap="round">
        <path d={curvePath(curve, 100, 100)} stroke="#fff" strokeOpacity=".5" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        {done > 0 && <path d={curvePath(curve, 100, 100, done)} stroke="#FDE68A" strokeWidth="3.5" vectorEffect="non-scaling-stroke" />}
      </svg>
      {done > 0 && <span className="absolute h-3.5 w-3.5 rounded-full border-[3px] border-white bg-amber-400 shadow" style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%`, transform: "translate(-50%, -50%)" }} />}
    </span>
  );
}
