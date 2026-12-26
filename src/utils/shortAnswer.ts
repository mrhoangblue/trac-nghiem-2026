/** Bật hoặc bỏ dấu âm ở đầu đáp số. Trả null khi các ô đã đầy: chèn thêm sẽ đẩy mất chữ số cuối của em. */
export function toggleMinusCells(cells: string[]): string[] | null {
  const digits = cells.filter((char) => char && char !== "-");
  const negative = cells[0] === "-";
  if (!negative && digits.length >= cells.length) return null;
  const next = negative ? digits : ["-", ...digits];
  return cells.map((_, index) => next[index] ?? "");
}
