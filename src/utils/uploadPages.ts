/** Chụp thêm trang thì nối vào sau các trang đã có, không thay mất trang cũ. */
export function appendPages<T>(current: T[], added: T[], max: number): T[] {
  return [...current, ...added].slice(0, max);
}

export function movePage<T>(pages: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= pages.length) return pages;
  const next = [...pages];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
