/** Mã lớp không dùng O, I, 0, 1 để khỏi đọc nhầm; dấu cách và gạch khi dán thì bỏ qua. */
export function readClassCode(raw: string): { code: string; rejected: string } {
  const typed = raw.toUpperCase().replace(/[\s\-–_.]/g, "");
  return {
    code: typed.replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6),
    rejected: [...new Set(typed.match(/[^A-HJ-NP-Z2-9]/g) ?? [])].join(""),
  };
}
