import { normalizeTeacherSearchInput } from "@/utils/searchKeywords";

export type CatalogStatus = "upcoming" | "open" | "closed";

/** Tìm không phân biệt dấu, chữ hoa; mọi từ em gõ đều phải có trong tên. */
export function matchesSearch(text: string, query: string): boolean {
  const target = normalizeTeacherSearchInput(text.normalize("NFC"));
  return normalizeTeacherSearchInput(query.normalize("NFC")).split(/\s+/).filter(Boolean).every((word) => target.includes(word));
}

/** "12A1", "Lớp 11 Toán", "K10-2026" → khối; null khi không đọc được. */
export function gradeFromClassName(name: string | undefined | null): string | null {
  const grade = name?.normalize("NFC").trim().match(/^(?:lớp\s*|k\s*)?(10|11|12)(?!\d)/i)?.[1];
  return grade ? `Lớp ${grade}` : null;
}

/** Đề em làm được ngay lên trước: đúng khối, chưa làm; đề đã đóng xuống cuối. Cùng nhóm thì giữ thứ tự cũ. */
export function sortCatalog<T extends { gradeLevel?: string | null; status?: CatalogStatus; submissionId?: string | null }>(exams: T[], grade: string | null): T[] {
  const mine = (exam: T) => grade !== null && (exam.gradeLevel === grade || (grade === "Lớp 12" && exam.gradeLevel === "Thi Thử TN THPT"));
  const weight = (exam: T) => (exam.status === "closed" ? 4 : 0) + (grade !== null && !mine(exam) ? 2 : 0) + (exam.submissionId ? 1 : 0);
  // Cùng nhóm: đúng tên khối đứng trước đề thi thử.
  const exact = (exam: T) => Number(grade !== null && mine(exam) && exam.gradeLevel !== grade);
  return [...exams].sort((a, b) => weight(a) - weight(b) || exact(a) - exact(b));
}

/** Đề đang mở và em còn lượt; maxRetries 0 là không giới hạn (cùng quy tắc với lúc bắt đầu làm bài). */
export function canRetake(status: CatalogStatus, maxRetries: number, attempts: number): boolean {
  return status === "open" && (maxRetries <= 0 || attempts < maxRetries);
}

/** Tìm trong một khối mà không ra: những khối khác có đề trùng tên, và bao nhiêu đề. */
export function otherGradeMatches(exams: Array<{ title: string; gradeLevel?: string | null }>, grade: string, query: string): Array<{ grade: string; count: number }> {
  const counts = new Map<string, number>();
  for (const exam of exams) {
    if (!exam.gradeLevel || exam.gradeLevel === grade || !matchesSearch(exam.title, query)) continue;
    counts.set(exam.gradeLevel, (counts.get(exam.gradeLevel) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ grade: name, count }));
}
