export type PartKey = "p1" | "p2" | "p3";
/** Số câu (Phần II: số ý) đúng và tổng số của một phần. */
export interface PartRate { key: PartKey; right: number; total: number }

interface ScoreParts { part1?: unknown; part2?: unknown; part3?: unknown }
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** Cộng tỉ lệ đúng từng phần qua nhiều bài, để em biết nên luyện phần nào. */
export function partRates(items: Array<ScoreParts | null | undefined>): PartRate[] {
  const sum: Record<PartKey, [number, number]> = { p1: [0, 0], p2: [0, 0], p3: [0, 0] };
  const add = (key: PartKey, right: unknown, total: unknown) => { sum[key][0] += num(right); sum[key][1] += num(total); };
  for (const item of items) {
    const [one, two, three] = [item?.part1, item?.part2, item?.part3] as Array<{ correct?: unknown; total?: unknown; details?: unknown } | undefined>;
    if (one) add("p1", one.correct, one.total);
    if (Array.isArray(two?.details)) for (const detail of two.details as Array<{ match?: unknown; maxMatch?: unknown }>) add("p2", detail?.match, detail?.maxMatch);
    if (three) add("p3", three.correct, three.total);
  }
  return (Object.keys(sum) as PartKey[]).flatMap((key) => (sum[key][1] > 0 ? [{ key, right: sum[key][0], total: sum[key][1] }] : []));
}
