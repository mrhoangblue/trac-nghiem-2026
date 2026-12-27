/**
 * Số báo danh của học sinh trong lớp: mã lớp 4 số + số thứ tự 2 số, ví dụ lớp 12A1 số 5 là 120105.
 * - Mã lớp không bao giờ bắt đầu bằng 0: phần mềm chấm phiếu bỏ các số 0 ở đầu.
 * - Số thứ tự cấp rồi thì giữ nguyên. Em rời lớp vẫn giữ chỗ, số đó không cấp cho em khác.
 */
import { compareVietnameseNames } from "@/utils/examResultStats";

export const MAX_ROLL = 999;
/** uid → số thứ tự, gồm cả em đã rời lớp. */
export type Rolls = Record<string, number>;
export interface ClassNumbering { code: string; rolls: Rolls }

export const isClassNumberCode = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{3}$/.test(value);
export const isRoll = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_ROLL;

/** 12A1 → 1201, 10 chuyên → 1001, 9A2 → 9002; tên không có khối lớp → 2001. */
export function suggestClassCode(name: string): string {
  const match = /(?<![\p{L}\d])(1[0-2]|[6-9])(?!\d)\s?[a-z]{0,2}[.\-]?(\d{1,2})?(?!\d)/iu.exec(name);
  const grade = !match ? "20" : match[1].length === 2 ? match[1] : `${match[1]}0`;
  return grade + String(Number(match?.[2] ?? 1) || 1).padStart(2, "0");
}

/** Mã gợi ý, hoặc mã trống kế tiếp cùng khối khi giáo viên đã có lớp dùng mã đó. */
export function freeClassCode(name: string, used: ReadonlySet<string>): string {
  const wanted = suggestClassCode(name);
  const grade = wanted.slice(0, 2);
  for (let step = 0; step < 99; step += 1) {
    const code = grade + String(((Number(wanted.slice(2)) - 1 + step) % 99) + 1).padStart(2, "0");
    if (!used.has(code)) return code;
  }
  for (let code = 2101; code <= 9999; code += 1) if (!used.has(String(code))) return String(code);
  throw new Error("NO_CLASS_CODE_LEFT");
}

/** Số thứ tự 2 chữ số; từ em thứ 100 mới dài 3 chữ số nên không trùng số báo danh nào trước đó. */
export const studentNumber = (code: string, roll: number): string => code + String(roll).padStart(2, "0");

/** Đọc phần đánh số từ tài liệu lớp, bỏ giá trị hỏng. */
export function readNumbering(classData: Record<string, unknown> | undefined): { code: string | null; rolls: Rolls } {
  const raw = classData?.studentRolls;
  const rolls = raw && typeof raw === "object"
    ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((entry): entry is [string, number] => isRoll(entry[1])))
    : {};
  return { code: isClassNumberCode(classData?.numberCode) ? classData.numberCode : null, rolls };
}

export function numberOf(classData: Record<string, unknown> | undefined, uid: string): string | null {
  const { code, rolls } = readNumbering(classData);
  return code && rolls[uid] ? studentNumber(code, rolls[uid]) : null;
}

type Named = { uid: string; name: string };
const alphabetical = (students: Named[]) => [...students].sort((a, b) => compareVietnameseNames(a.name, b.name) || (a.uid < b.uid ? -1 : 1));

/** Cấp số cho các em chưa có, theo A–Z trong nhóm mới, nối tiếp số lớn nhất từng cấp. */
export function assignRolls(rolls: Rolls, students: Named[]): Rolls {
  const next = { ...rolls };
  let last = Math.max(0, ...Object.values(rolls));
  for (const student of alphabetical(students.filter(({ uid }) => !rolls[uid]))) {
    last += 1;
    if (last > MAX_ROLL) throw new Error("NO_ROLL_LEFT");
    next[student.uid] = last;
  }
  return next;
}

/** Đánh lại từ 1 theo A–Z cho các em đang học. */
export const sortedRolls = (students: Named[]): Rolls => assignRolls({}, students);

/** Đổi số của một em. Số đang thuộc em khác thì hai em đổi chỗ; thuộc em đã rời lớp thì lấy lại số đó. */
export function changeRoll(rolls: Rolls, uid: string, roll: number, current: ReadonlySet<string>): Rolls {
  const next = { ...rolls };
  const holder = Object.keys(rolls).find((id) => id !== uid && rolls[id] === roll);
  if (holder && current.has(holder) && rolls[uid]) next[holder] = rolls[uid];
  else if (holder) delete next[holder];
  next[uid] = roll;
  return next;
}
