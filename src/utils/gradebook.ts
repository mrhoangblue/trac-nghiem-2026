/** Sổ điểm lớp: học sinh × (bài thi, bài tập). Mọi điểm quy về thang 10 khi tính trung bình. */
export type GradebookCell =
  | { state: "none" }
  | { state: "pending"; /** Đã nộp, chờ chấm. */ }
  | { state: "scored"; score: number };

export interface GradebookColumn { id: string; kind: "exam" | "assignment"; title: string; max: number }
export interface GradebookRow { studentId: string; name: string; email: string; cells: GradebookCell[]; average: number | null; submitted: number }

const round = (value: number) => Math.round(value * 100) / 100;

/** Điểm một ô trên thang 10; null khi chưa có điểm. */
export function normalizedScore(cell: GradebookCell, max: number): number | null {
  return cell.state === "scored" && max > 0 ? (cell.score / max) * 10 : null;
}

/** Trung bình các ô đã có điểm (thang 10); null khi chưa ô nào có điểm. */
export function gradebookAverage(cells: GradebookCell[], columns: Array<Pick<GradebookColumn, "max">>): number | null {
  const values = cells.map((cell, index) => normalizedScore(cell, columns[index]?.max ?? 10)).filter((value): value is number => value !== null);
  return values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}
