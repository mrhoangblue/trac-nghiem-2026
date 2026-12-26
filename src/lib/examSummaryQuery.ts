import "server-only";
import { adminDb } from "@/lib/firebaseAdmin";

/** Các trường đủ để hiện một thẻ đề. Không kéo nội dung câu hỏi (mỗi đề nặng hàng trăm KB). */
const SUMMARY_FIELDS = ["title", "description", "questionCount", "duration", "startTime", "endTime", "createdAt", "part1Count", "part2Count", "part3Count", "part4Count", "maxRetries"];

/** Đề được giao cho lớp (cả trường cũ `classIds`), không trùng nhau. */
export async function loadClassExams(classId: string, fields: string[] = SUMMARY_FIELDS): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const [targeted, legacy] = await Promise.all([
    adminDb.collection("exams").where("targetClassIds", "array-contains", classId).select(...fields).get(),
    adminDb.collection("exams").where("classIds", "array-contains", classId).select(...fields).get(),
  ]);
  return [...new Map([...targeted.docs, ...legacy.docs].map((document) => [document.id, document])).values()];
}

/** Đề cũ chưa lưu questionCount thì đọc lại riêng đề đó để đếm. */
export async function examQuestionCount(document: FirebaseFirestore.QueryDocumentSnapshot): Promise<number> {
  const stored = document.data().questionCount;
  if (stored !== undefined && stored !== null) return Number(stored);
  const questions = (await document.ref.get()).data()?.questions;
  return Array.isArray(questions) ? questions.length : 0;
}
