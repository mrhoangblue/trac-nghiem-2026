import "server-only";
import { adminDb } from "@/lib/firebaseAdmin";

/**
 * Bài nộp của đúng một người ở một đề. Trước đây các API đọc bài của mọi học sinh
 * rồi mới lọc: đề càng đông người làm thì mở bài càng chậm.
 */
export async function loadOwnSubmissions(examId: string, email: string): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const trimmed = email.trim();
  if (!trimmed) return [];
  const snapshot = await adminDb.collection("submissions")
    .where("examId", "==", examId)
    .where("studentEmail", "in", [...new Set([trimmed, trimmed.toLowerCase()])])
    .get();
  return snapshot.docs;
}
