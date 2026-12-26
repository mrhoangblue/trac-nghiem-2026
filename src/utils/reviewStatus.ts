import type { ParsedQuestion } from "@/utils/latexParser";
import { normalizeAnswer } from "@/utils/examTypes";

/** right: đúng hết; partial: tự luận được một phần; wrong: làm chưa đúng; blank: bỏ trống; pending: tự luận chờ chấm. */
export type QuestionStatus = "right" | "partial" | "wrong" | "blank" | "pending";

interface EssayScores { scores: Record<string, number>; maxPoints: Map<number, number>; graded?: boolean }

export function questionStatus(
  q: ParsedQuestion,
  p1Ans: Record<number, number>, p2Ans: Record<number, (boolean | null)[]>, p3Ans: Record<number, string>,
  essay?: EssayScores,
): QuestionStatus {
  if (q.type === "essay") {
    if (!essay || essay.graded === false) return "pending";
    const max = essay.maxPoints.get(q.id) ?? 0;
    const got = essay.scores[q.id] ?? 0;
    if (max > 0 && got >= max - 1e-9) return "right";
    return got > 0 ? "partial" : "wrong";
  }
  if (q.type === "multiple_choice") {
    if (p1Ans[q.id] === undefined) return "blank";
    return p1Ans[q.id] === q.correctAnswer ? "right" : "wrong";
  }
  if (q.type === "true_false") {
    const row = p2Ans[q.id] ?? [];
    if (!row.some((value) => value === true || value === false)) return "blank";
    return (q.correctAnswer as boolean[]).every((value, index) => value === row[index]) ? "right" : "wrong";
  }
  const student = normalizeAnswer(p3Ans[q.id] ?? "");
  if (!student) return "blank";
  return student === normalizeAnswer(String(q.correctAnswer ?? "")) ? "right" : "wrong";
}

export interface ReviewAdvice {
  good: string | null;
  next: { kind: "blank"; count: number } | { kind: "section"; label: string } | null;
}

/** Một phần làm tốt và MỘT việc nên làm tiếp: ít việc thì em mới làm. ratio null = chưa chấm. */
export function reviewAdvice(sections: Array<{ label: string; ratio: number | null }>, blankCount: number, totalCount: number): ReviewAdvice {
  const scored = sections.filter((item): item is { label: string; ratio: number } => item.ratio !== null);
  const best = scored.reduce<{ label: string; ratio: number } | null>((top, item) => (!top || item.ratio > top.ratio ? item : top), null);
  const weakest = scored.filter((item) => item.ratio < 1).reduce<{ label: string; ratio: number } | null>((low, item) => (!low || item.ratio < low.ratio ? item : low), null);
  const next: ReviewAdvice["next"] = blankCount > 0 && blankCount * 3 >= totalCount
    ? { kind: "blank", count: blankCount }
    : weakest ? { kind: "section", label: weakest.label } : null;
  const good = best && best.ratio >= 0.5 && !(next?.kind === "section" && next.label === best.label) ? best.label : null;
  return { good, next };
}
