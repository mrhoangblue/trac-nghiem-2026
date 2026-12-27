import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { assignRolls, changeRoll, freeClassCode, numberOf, readNumbering, sortedRolls, type ClassNumbering, type Rolls } from "@/utils/studentNumber";

type ClassData = FirebaseFirestore.DocumentData;
export type NumberingChange = { type: "code"; code: string } | { type: "roll"; studentId: string; roll: number } | { type: "sort" };

const studentIdsOf = (data: ClassData): string[] => (Array.isArray(data.studentIds) ? data.studentIds : []).filter((id: unknown): id is string => typeof id === "string" && id.length > 0);

function complete(data: ClassData): ClassNumbering | null {
  const { code, rolls } = readNumbering(data);
  return code && studentIdsOf(data).every((id) => rolls[id]) ? { code, rolls } : null;
}

/** Cấp mã lớp và số thứ tự còn thiếu, kèm thay đổi của giáo viên nếu có. Trả null khi lớp không còn. */
export async function updateClassNumbering(classId: string, change?: NumberingChange): Promise<ClassNumbering | "CODE_TAKEN" | "NOT_MEMBER" | null> {
  const classRef = adminDb.collection("classes").doc(classId);
  return adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(classRef);
    const data = snapshot.data();
    if (!data) return null;
    const ready = complete(data);
    if (ready && !change) return ready;

    const ids = studentIdsOf(data);
    const now = readNumbering(data);
    let { code } = now;
    if (!code || change?.type === "code") {
      const siblings = await transaction.get(adminDb.collection("classes").where("teacherId", "==", data.teacherId ?? "").select("numberCode"));
      const used = new Set(siblings.docs.filter((item) => item.id !== classId).map((item) => String(item.data().numberCode ?? "")));
      if (change?.type === "code" && used.has(change.code)) return "CODE_TAKEN";
      code = change?.type === "code" ? change.code : freeClassCode(String(data.name ?? ""), used);
    }

    let rolls: Rolls = now.rolls;
    if (change?.type === "sort" || ids.some((id) => !rolls[id])) {
      const wanted = change?.type === "sort" ? ids : ids.filter((id) => !rolls[id]);
      const profiles = wanted.length
        ? await transaction.getAll(...wanted.map((id) => adminDb.collection("users").doc(id)), { fieldMask: ["fullName", "displayName", "email"] })
        : [];
      const students = profiles.map((profile) => ({ uid: profile.id, name: String(profile.data()?.fullName ?? profile.data()?.displayName ?? profile.data()?.email ?? "") }));
      rolls = change?.type === "sort" ? sortedRolls(students) : assignRolls(rolls, students);
    }
    if (change?.type === "roll") {
      if (!ids.includes(change.studentId)) return "NOT_MEMBER";
      rolls = changeRoll(rolls, change.studentId, change.roll, new Set(ids));
    }
    transaction.update(classRef, { numberCode: code, studentRolls: rolls, updatedAt: FieldValue.serverTimestamp() });
    return { code, rolls };
  });
}

/** Số báo danh của một em trong lớp đã đọc sẵn; lớp cũ chưa đánh số thì đánh số luôn. */
export async function studentNumberIn(classId: string, data: ClassData, uid: string): Promise<string | null> {
  if (!studentIdsOf(data).includes(uid)) return null;
  const known = numberOf(data, uid);
  if (known) return known;
  const numbering = await updateClassNumbering(classId);
  return numbering && typeof numbering === "object" ? numberOf({ numberCode: numbering.code, studentRolls: numbering.rolls }, uid) : null;
}

/**
 * Số báo danh dùng cho một đề: theo lớp được giao đề; đề mở cho mọi người thì theo lớp của chính giáo viên ra đề.
 * Không bao giờ chặn việc làm bài: lỗi thì coi như không có số báo danh.
 */
export async function examCandidate(exam: ClassData, uid: string): Promise<{ number: string; className: string } | null> {
  try {
    const mine = (await adminDb.collection("classes").where("studentIds", "array-contains", uid).get()).docs
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!mine.length) return null;
    const targets = new Set<unknown>([
      ...(Array.isArray(exam.targetClassIds) ? exam.targetClassIds : []),
      ...(Array.isArray(exam.classIds) ? exam.classIds : []),
    ]);
    let chosen = mine.find((item) => targets.has(item.id));
    if (!chosen && typeof exam.authorEmail === "string" && exam.authorEmail) {
      const author = await adminDb.collection("users").where("email", "==", exam.authorEmail).limit(1).select().get();
      chosen = author.empty ? undefined : mine.find((item) => item.data().teacherId === author.docs[0].id);
    }
    if (!chosen) return null;
    const number = await studentNumberIn(chosen.id, chosen.data(), uid);
    return number ? { number, className: String(chosen.data().name ?? "") } : null;
  } catch (error) {
    console.error("Load candidate number failed:", error);
    return null;
  }
}
