/** Chỗ trong bài mà câu hỏi nhắc tới: phút của video hoặc trang của tài liệu. */
export type MomentKind = "video" | "pdf";
export interface MomentPart { text: string; at?: number }

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export const momentText = (kind: MomentKind, value: number) => kind === "video" ? `Phút ${formatClock(value)}` : `Trang ${value}`;

const PATTERN: Record<MomentKind, RegExp> = {
  video: /phút\s+(\d{1,3}(?::[0-5]\d){1,2})(?!\d)/giu,
  pdf: /trang\s+(\d{1,3})(?!\d)/giu,
};

/** Cắt câu hỏi thành chữ thường và chỗ bấm được (`at` là giây hoặc số trang). */
export function splitMoments(body: string, kind: MomentKind): MomentPart[] {
  const text = body.normalize("NFC");
  const parts: MomentPart[] = [];
  let from = 0;
  for (const match of text.matchAll(PATTERN[kind])) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ text: match[0], at: match[1].split(":").reduce((sum, part) => sum * 60 + Number(part), 0) });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** Giây mở lại video. Mới xem vài giây hoặc đã gần hết thì xem từ đầu. */
export function resumeSecond(saved: { at: number; of?: number } | undefined): number {
  if (!saved || !(saved.at >= 20) || (saved.of && saved.at > saved.of - 15)) return 0;
  return Math.floor(saved.at);
}
