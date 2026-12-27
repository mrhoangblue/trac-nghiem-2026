import "server-only";
import { adminDb } from "@/lib/firebaseAdmin";
import type { ExamResultSummary } from "@/utils/examResultSummary";
import { creditPet, newPet, type PetEvent, type PetState } from "@/utils/pet";
import type { PracticeState } from "@/utils/practice";

/** Cú dành cho học sinh đang ở trong ít nhất một lớp đang hoạt động. Giáo viên được xem thử. */
export async function canHavePet(user: { uid: string; role: string }): Promise<boolean> {
  if (user.role === "admin" || user.role === "mod") return true;
  const classes = await adminDb.collection("classes").where("studentIds", "array-contains", user.uid).select("isActive").get();
  return classes.docs.some((item) => item.data().isActive === true);
}

export const petRef = (uid: string) => adminDb.collection("student_pets").doc(uid);
export const practiceRef = (uid: string) => adminDb.collection("student_practice").doc(uid);

/** Chưa có cú: tặng một hạt để em cho ăn thử ngay. Tài liệu cũ có thể thiếu trường mới thêm. */
export const readPet = (data: FirebaseFirestore.DocumentData | undefined, now: number): PetState => (data ? { ...newPet(now), ...(data as Partial<PetState>) } : { ...newPet(now), seeds: 1 });

export interface PracticeDocument { items: Record<string, PracticeState>; /** Số câu sai chưa chắc ở lần mở gần nhất, kể cả câu chưa tới hạn. */ open: string[] }
export const readPractice = (data: FirebaseFirestore.DocumentData | undefined): PracticeDocument => ({ items: data?.items ?? {}, open: Array.isArray(data?.open) ? data.open : [] });

export function petEvents(results: Iterable<ExamResultSummary>, assignments: Iterable<[string, number]>): PetEvent[] {
  return [
    // Nộp đề trắng (0 điểm) không được hạt; bài chờ chấm vẫn được.
    ...[...results].filter((item) => item.latestSubmittedAtMillis > 0 && item.latestTotal !== 0).map((item) => ({ key: `de:${item.examId}`, at: item.latestSubmittedAtMillis, kind: "exam" as const })),
    ...[...assignments].filter(([, at]) => at > 0).map(([id, at]) => ({ key: `bt:${id}`, at, kind: "assignment" as const })),
  ];
}

/** Đọc cú, cộng hạt cho bài mới nộp. Lần đầu thì tạo trứng. */
export async function syncPet(uid: string, events: PetEvent[], now: number): Promise<PetState> {
  return adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(petRef(uid));
    const current = readPet(snapshot.data(), now);
    const next = creditPet(current, events, now);
    if (!snapshot.exists || next !== current) transaction.set(petRef(uid), next);
    return next;
  });
}
