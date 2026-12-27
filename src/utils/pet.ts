import { vnDay, vnDayStart } from "@/utils/vnTime";

/**
 * Cú học cùng em. Hạt chỉ đến từ việc học thật; cú không ốm, không tụt cấp, không mất hạt.
 * File này chỉ có quy tắc, không đọc ghi dữ liệu.
 */
export type DecorSlot = "head" | "face" | "neck" | "scene";
export interface PetState {
  name: string;
  /** Tổng hạt đã được, và số hạt cú đã ăn. */
  seeds: number;
  eaten: number;
  /** Hạt được mỗi ngày (số thứ tự ngày giờ Việt Nam). */
  days: Record<string, number>;
  /** Bài đã tính, để không tính hai lần. */
  credited: string[];
  assignments: number;
  exams: number;
  /** Số câu luyện lại làm đúng. */
  fixed: number;
  wear: Partial<Record<DecorSlot, string>>;
  startedAt: number;
  lastAt: number;
}
export interface PetEvent { key: string; at: number; kind: "assignment" | "exam" }

export const DAILY_SEEDS = 3;
export const FIXED_PER_SEED = 3;
const KEEP_DAYS = 30;

export const PET_STAGES = [
  { name: "Trứng cú", from: 0 },
  { name: "Cú con", from: 3 },
  { name: "Cú nhỡ", from: 12 },
  { name: "Cú trưởng thành", from: 30 },
  { name: "Cú hiền triết", from: 60 },
] as const;

export function newPet(now: number): PetState {
  return { name: "", seeds: 0, eaten: 0, days: {}, credited: [], assignments: 0, exams: 0, fixed: 0, wear: {}, startedAt: now, lastAt: now };
}

function addSeed(pet: PetState, at: number): PetState {
  const day = vnDay(at);
  const got = pet.days[day] ?? 0;
  if (got >= DAILY_SEEDS) return pet;
  const days = Object.fromEntries(Object.entries(pet.days).filter(([key]) => day - Number(key) < KEEP_DAYS));
  return { ...pet, seeds: pet.seeds + 1, days: { ...days, [day]: got + 1 } };
}

/** Cộng hạt cho bài mới nộp. Không có gì mới thì trả lại đúng đối tượng cũ, để khỏi ghi thừa. */
export function creditPet(pet: PetState, events: PetEvent[], now: number): PetState {
  const known = new Set(pet.credited);
  const from = vnDayStart(vnDay(pet.startedAt));
  let next = pet;
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    if (known.has(event.key) || event.at < from || event.at > now + 60_000) continue;
    known.add(event.key);
    next = addSeed({
      ...next, credited: [...next.credited, event.key], lastAt: Math.max(next.lastAt, event.at),
      assignments: next.assignments + (event.kind === "assignment" ? 1 : 0), exams: next.exams + (event.kind === "exam" ? 1 : 0),
    }, event.at);
  }
  return next;
}

export function creditPractice(pet: PetState, correct: boolean, now: number): PetState {
  const next = { ...pet, lastAt: now, fixed: pet.fixed + (correct ? 1 : 0) };
  return correct && next.fixed % FIXED_PER_SEED === 0 ? addSeed(next, now) : next;
}

export const feedPet = (pet: PetState): PetState => (pet.eaten < pet.seeds ? { ...pet, eaten: pet.eaten + 1 } : pet);

export interface PetStage { level: number; name: string; /** Hạt còn thiếu để lớn thêm một bậc; 0 khi đã lớn hết. */ left: number; next: string | null; /** 0–1 trong bậc hiện tại. */ progress: number }
export function petStage(eaten: number): PetStage {
  let level = 0;
  PET_STAGES.forEach((stage, index) => { if (eaten >= stage.from) level = index; });
  const next = PET_STAGES[level + 1];
  if (!next) return { level, name: PET_STAGES[level].name, left: 0, next: null, progress: 1 };
  const from = PET_STAGES[level].from;
  return { level, name: PET_STAGES[level].name, left: next.from - eaten, next: next.name, progress: (eaten - from) / (next.from - from) };
}

type Count = "assignments" | "exams" | "fixed" | "eaten";
const UNIT: Record<Count, string> = { assignments: "bài tập", exams: "đề", fixed: "câu luyện đúng", eaten: "hạt cho cú ăn" };
export const PET_DECOR: ReadonlyArray<{ id: string; slot: DecorSlot; name: string; by: Count; need: number }> = [
  { id: "mam", slot: "head", name: "Mầm lá", by: "eaten", need: 3 },
  { id: "khan", slot: "neck", name: "Khăn len", by: "assignments", need: 3 },
  { id: "no", slot: "neck", name: "Nơ đỏ", by: "exams", need: 5 },
  { id: "kinh", slot: "face", name: "Kính tròn", by: "fixed", need: 10 },
  { id: "mu", slot: "head", name: "Mũ cử nhân", by: "eaten", need: 30 },
  { id: "sine", slot: "scene", name: "Đồi hình sin", by: "assignments", need: 10 },
  { id: "bell", slot: "scene", name: "Núi hình chuông", by: "fixed", need: 30 },
  { id: "cubic", slot: "scene", name: "Dốc bậc ba", by: "exams", need: 10 },
];

export interface DecorItem { id: string; slot: DecorSlot; name: string; open: boolean; worn: boolean; left: string }
export function decorView(pet: PetState): DecorItem[] {
  return PET_DECOR.map(({ id, slot, name, by, need }) => {
    const open = pet[by] >= need;
    return { id, slot, name, open, worn: open && pet.wear[slot] === id, left: open ? "" : `Còn ${need - pet[by]} ${UNIT[by]}` };
  });
}

export function wearDecor(pet: PetState, id: string): PetState {
  const item = PET_DECOR.find((entry) => entry.id === id);
  if (!item || pet[item.by] < item.need) return pet;
  const wear = { ...pet.wear };
  if (wear[item.slot] === id) delete wear[item.slot]; else wear[item.slot] = id;
  return { ...pet, wear };
}

/** Phần gửi cho giao diện. */
export interface PetView {
  name: string; seeds: number; eaten: number; todaySeeds: number; fixed: number;
  stage: PetStage; decor: DecorItem[]; wear: PetState["wear"];
  /** Ba ngày chưa học: cú ngủ, em chạm vào là dậy. */
  asleep: boolean;
}
export function petView(pet: PetState, now: number): PetView {
  return {
    name: pet.name, seeds: pet.seeds - pet.eaten, eaten: pet.eaten, todaySeeds: pet.days[vnDay(now)] ?? 0, fixed: pet.fixed,
    stage: petStage(pet.eaten), decor: decorView(pet), wear: pet.wear, asleep: vnDay(now) - vnDay(pet.lastAt) >= 3,
  };
}

/** Tên cú: bỏ khoảng trắng thừa, tối đa 16 ký tự. */
export const cleanPetName = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 16) : "");
