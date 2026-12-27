import type { DecorSlot } from "@/utils/pet";

export type OwlMood = "calm" | "happy" | "sleep";

const FUR = "#A9602A", DARK = "#7C421A", CREAM = "#FBE6C2", BEAK = "#F4A51C", INK = "#2A1A10";

function Egg({ cracks }: { cracks: number }) {
  return (
    <>
      <path d="M100 38c34 0 56 52 56 88a56 50 0 0 1-112 0c0-36 22-88 56-88z" fill={CREAM} />
      <path d="M156 126a56 50 0 0 1-104 25c52 12 86-30 72-105 20 17 32 53 32 80z" fill="#EBC98F" />
      {[[78, 82, 7], [116, 104, 9], [84, 132, 8], [120, 146, 5], [104, 70, 4]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill={FUR} opacity=".55" />)}
      {cracks > 0 && <path d="M58 108l14-10 10 14 14-13 9 12" fill="none" stroke={DARK} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />}
      {cracks > 1 && <path d="M105 111l13-14 11 13 14-10" fill="none" stroke={DARK} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />}
    </>
  );
}

function Eyes({ mood, r }: { mood: OwlMood; r: number }) {
  const y = 86;
  return (
    <>
      {[74, 126].map((x) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r + 7} fill={CREAM} />
          {mood === "calm" ? (
            <g className="owl-blink">
              <circle cx={x} cy={y} r={r - 4} fill={INK} />
              <circle cx={x + 5} cy={y - 6} r="5" fill="#fff" /><circle cx={x - 5} cy={y + 5} r="2.5" fill="#fff" opacity=".8" />
            </g>
          ) : <path d={mood === "happy" ? `M${x - 13} ${y + 5}q13-17 26 0` : `M${x - 13} ${y}q13 13 26 0`} fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />}
        </g>
      ))}
    </>
  );
}

/** Cú vẽ bằng nét, không dùng ảnh: đổi bậc, đổi vẻ mặt và đeo đồ được. Bụng cú mang một đường cong nhỏ. */
export default function Owl({ level, eaten = 0, mood = "calm", wear = {}, className = "", label }: {
  level: number; eaten?: number; mood?: OwlMood; wear?: Partial<Record<DecorSlot, string>>; className?: string;
  /** Để trống khi chữ bên cạnh đã nói thay. */
  label?: string;
}) {
  const grown = level >= 2, adult = level >= 3, sage = level >= 4;
  const size = [1, 0.74, 0.86, 1, 1][level] ?? 1;
  return (
    <svg viewBox="0 0 200 200" className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <ellipse cx="100" cy="184" rx={level === 0 ? 46 : 50 * size} ry="7" fill="#000" opacity=".18" />
      {level === 0 ? <g className="owl-breathe"><g transform="translate(0 6)"><Egg cracks={eaten} /></g></g> : (
        <g transform={`translate(${100 - 100 * size} ${184 - 184 * size}) scale(${size})`}>
          <path d="M80 174v10M88 174v10M112 174v10M120 174v10" stroke={BEAK} strokeWidth="6" strokeLinecap="round" />
          <g className="owl-breathe">
            {/* Thân và tai */}
            {grown && <path d={adult ? "M44 78L38 28l36 24h52l36-24-6 50z" : "M48 76l-4-32 30 14h52l30-14-4 32z"} fill={DARK} />}
            <path d="M100 46c40 0 62 24 62 66 0 40-24 66-62 66s-62-26-62-66c0-42 22-66 62-66z" fill={FUR} />
            {!grown && <path d="M92 48q-2-14 6-18M102 47q4-12 13-12" stroke={FUR} strokeWidth="6" strokeLinecap="round" fill="none" />}
            {/* Bụng: đồ thị y = sin x */}
            <path d="M100 112c26 0 38 14 38 32s-16 30-38 30-38-12-38-30 12-32 38-32z" fill={CREAM} />
            <path d="M72 144q9-18 18 0t18 0 18 0" fill="none" stroke={sage ? BEAK : FUR} strokeWidth={sage ? 5 : 4} strokeLinecap="round" />
            {/* Cánh */}
            <g className={mood === "happy" ? "owl-flap" : ""}><path d="M44 100c-14 18-16 42-4 60 14-8 20-32 16-56z" fill={DARK} /><path d="M156 100c14 18 16 42 4 60-14-8-20-32-16-56z" fill={DARK} /></g>
            <Eyes mood={mood} r={grown ? 21 : 24} />
            <path d="M91 98h18l-9 15z" fill={BEAK} />
            {mood === "happy" && <><ellipse cx="50" cy="112" rx="8" ry="5" fill="#EF7D66" opacity=".7" /><ellipse cx="150" cy="112" rx="8" ry="5" fill="#EF7D66" opacity=".7" /></>}
            {sage && <path d="M52 62q18-13 36 0M112 62q18-13 36 0" stroke={CREAM} strokeWidth="7" strokeLinecap="round" fill="none" />}
            {/* Đồ đeo */}
            {wear.neck === "khan" && <><path d="M46 122q54 26 108 0l2 14q-56 27-112 0z" fill="#0F766E" /><path d="M126 136l20-5 6 36-18 3z" fill="#115E59" /><path d="M130 158l20-3" stroke={CREAM} strokeWidth="3" /></>}
            {wear.neck === "no" && <><path d="M100 126l-26-13v27zM100 126l26-13v27z" fill="#BE123C" /><circle cx="100" cy="126" r="7" fill="#881337" /></>}
            {wear.face === "kinh" && <g fill="none" stroke={INK} strokeWidth="5"><circle cx="74" cy="86" r="27" /><circle cx="126" cy="86" r="27" /><path d="M96 82q4-4 8 0" /></g>}
            {wear.head === "mam" && <><path d="M100 48V26" stroke="#15803D" strokeWidth="5" strokeLinecap="round" /><path d="M100 30c-4-15-18-18-26-15 2 13 13 19 26 15zM100 26c3-14 16-19 26-15-2 12-13 18-26 15z" fill="#22A559" /></>}
            {wear.head === "mu" && <><path d="M66 46v14q34 14 68 0V46z" fill="#111C44" /><path d="M100 14l60 22-60 22-60-22z" fill="#1D2B64" /><path d="M150 38v24" stroke={BEAK} strokeWidth="4" /><circle cx="150" cy="66" r="6" fill={BEAK} /></>}
          </g>
        </g>
      )}
      {mood === "sleep" && level > 0 && <g fill="currentColor" fontWeight="800" fontFamily="var(--font-jakarta)"><text x="156" y="52" fontSize="22">z</text><text x="172" y="34" fontSize="16">z</text></g>}
    </svg>
  );
}
