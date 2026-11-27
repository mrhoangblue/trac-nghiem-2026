import "server-only";
/**
 * Báo cáo cho phụ huynh qua link riêng, không cần tài khoản. Token ngẫu nhiên 256 bit chỉ lưu dạng băm,
 * link hết hạn sau 90 ngày và giáo viên thu hồi được. Báo cáo chỉ có điểm và tiến độ, không có email,
 * ảnh bài làm hay nhận xét chi tiết.
 */
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { assignmentMaxScore, submissionId } from "@/lib/assignmentGrading";
import { loadStudentResults } from "@/lib/examResults";
import { progressDocumentId } from "@/utils/courseProgress";

export const PARENT_LINKS = "parent_report_links";
export const LINK_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Tạo link mới cho một học sinh và thu hồi các link cũ của học sinh đó trong lớp. */
export async function createParentLink(input: { classId: string; studentId: string; createdBy: string }): Promise<{ token: string; expiresAtMillis: number }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAtMillis = Date.now() + LINK_TTL_MS;
  const links = adminDb.collection(PARENT_LINKS);
  const active = activeLinks(input.classId, input.studentId);
  const slot = linkSlot(input.classId, input.studentId);
  const tokenHash = hashToken(token);
  await adminDb.runTransaction(async (transaction) => {
    await transaction.get(slot);
    const old = await transaction.get(active);
    old.docs.forEach((item) => transaction.update(item.ref, { revoked: true }));
    transaction.set(links.doc(tokenHash), {
      classId: input.classId, studentId: input.studentId, createdBy: input.createdBy,
      createdAt: FieldValue.serverTimestamp(), expiresAt: Timestamp.fromMillis(expiresAtMillis), revoked: false,
    });
    transaction.set(slot, { tokenHash });
  });
  return { token, expiresAtMillis };
}

function activeLinks(classId: string, studentId: string) {
  return adminDb.collection(PARENT_LINKS).where("classId", "==", classId)
    .where("studentId", "==", studentId).where("revoked", "==", false);
}

function linkSlot(classId: string, studentId: string) {
  return adminDb.collection("parent_report_link_slots").doc(hashToken(JSON.stringify([classId, studentId])));
}

export async function revokeParentLinks(classId: string, studentId: string): Promise<void> {
  const slot = linkSlot(classId, studentId);
  await adminDb.runTransaction(async (transaction) => {
    await transaction.get(slot);
    const old = await transaction.get(activeLinks(classId, studentId));
    old.docs.forEach((item) => transaction.update(item.ref, { revoked: true }));
    transaction.set(slot, { tokenHash: null });
  });
}

export interface ParentReport {
  studentName: string;
  className: string;
  teacherName: string;
  generatedAtMillis: number;
  exams: Array<{ title: string; status: "none" | "pending" | "scored"; best: number | null; latest: number | null; attempts: number }>;
  assignments: Array<{ title: string; max: number; status: "none" | "pending" | "scored"; score: number | null; dueAt: string | null }>;
  courses: Array<{ title: string; done: number; total: number }>;
  average: number | null;
}

/** Dựng báo cáo từ token; null khi token sai, hết hạn hoặc đã thu hồi. */
export async function buildParentReport(token: string): Promise<ParentReport | null> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const link = (await adminDb.collection(PARENT_LINKS).doc(hashToken(token)).get()).data();
  if (!link || link.revoked === true || !(link.expiresAt instanceof Timestamp) || link.expiresAt.toMillis() < Date.now()) return null;
  const classId = String(link.classId);
  const studentId = String(link.studentId);

  const [classSnapshot, userSnapshot] = await Promise.all([
    adminDb.collection("classes").doc(classId).get(),
    adminDb.collection("users").doc(studentId).get(),
  ]);
  const classData = classSnapshot.data();
  // Học sinh đã rời lớp thì link ngừng hiệu lực.
  if (!classData || !Array.isArray(classData.studentIds) || !classData.studentIds.includes(studentId)) return null;
  const profile = userSnapshot.data() ?? {};

  const [targeted, legacy, assignmentSnapshot, courseSnapshot, results] = await Promise.all([
    adminDb.collection("exams").where("targetClassIds", "array-contains", classId).select("title").get(),
    adminDb.collection("exams").where("classIds", "array-contains", classId).select("title").get(),
    adminDb.collection("class_assignments").where("classId", "==", classId).get(),
    adminDb.collection("class_courses").where("classId", "==", classId).get(),
    loadStudentResults(studentId, String(profile.email ?? "")),
  ]);

  const exams = [...new Map([...targeted.docs, ...legacy.docs].map((item) => [item.id, item])).values()].map((item) => {
    const result = results.get(item.id);
    return {
      title: String(item.data().title ?? "Bài thi"),
      status: !result ? "none" as const : result.bestTotal !== null ? "scored" as const : "pending" as const,
      best: result?.bestTotal ?? null, latest: result?.latestTotal ?? null, attempts: result?.attempts ?? 0,
    };
  });

  const submissions = assignmentSnapshot.empty ? [] : await adminDb.getAll(...assignmentSnapshot.docs.map((item) => adminDb.collection("class_assignment_submissions").doc(submissionId(item.id, studentId))));
  const assignments = assignmentSnapshot.docs.map((item, index) => {
    const data = submissions[index].data();
    const score = data?.gradingStatus === "graded" && typeof data.grade?.score === "number" ? data.grade.score : null;
    const due = item.data().dueAt;
    return {
      title: String(item.data().title ?? "Bài tập"), max: assignmentMaxScore(item.data()),
      status: !data ? "none" as const : score !== null ? "scored" as const : "pending" as const,
      score, dueAt: due instanceof Timestamp ? due.toDate().toISOString() : null,
    };
  });

  const published = courseSnapshot.docs.filter((item) => item.data().published === true);
  const progress = published.length ? await adminDb.getAll(...published.map((item) => adminDb.collection("class_course_progress").doc(progressDocumentId(classId, item.id, studentId)))) : [];
  const courses = published.map((item, index) => {
    const data = item.data();
    const total = Array.isArray(data.lessons)
      ? data.lessons.reduce((sum: number, lesson: { resources?: unknown[] }) => sum + (Array.isArray(lesson.resources) ? lesson.resources.length : 0), 0)
      : Array.isArray(data.resources) ? data.resources.length : 0;
    const done = progress[index]?.data()?.completedResourceIds;
    return { title: String(data.title ?? "Khóa học"), done: Array.isArray(done) ? Math.min(done.length, total) : 0, total };
  });

  const scores10 = [
    ...exams.filter((item) => item.best !== null).map((item) => item.best as number),
    ...assignments.filter((item) => item.score !== null && item.max > 0).map((item) => (item.score as number) / item.max * 10),
  ];
  return {
    studentName: String(profile.fullName ?? profile.displayName ?? "Học sinh"),
    className: String(classData.name ?? "Lớp học"),
    teacherName: String(classData.teacherName ?? ""),
    generatedAtMillis: Date.now(),
    exams, assignments, courses,
    average: scores10.length ? Math.round(scores10.reduce((sum, value) => sum + value, 0) / scores10.length * 100) / 100 : null,
  };
}
