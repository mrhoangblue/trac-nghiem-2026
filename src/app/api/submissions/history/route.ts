import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { configuredReleaseState } from "@/lib/examAnswerRelease";
import { sweepAutoGradesInBackground } from "@/lib/essayGrading";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import { partRates } from "@/utils/partRates";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });

    const snapshot = await adminDb.collection("submissions").where("studentEmail", "==", user.email).get();
    const owned = snapshot.docs.filter((doc) => {
      const data = doc.data();
      return (!data.uid || data.uid === user.uid) && data.status !== "IN_PROGRESS";
    });
    const examIds = [...new Set(owned.flatMap((doc) => {
      const id = doc.data().examId;
      return typeof id === "string" && id && !id.includes("/") ? [id] : [];
    }))];
    const exams = new Map<string, FirebaseFirestore.DocumentData>();
    for (let offset = 0; offset < examIds.length; offset += 100) {
      const refs = examIds.slice(offset, offset + 100).map((id) => adminDb.collection("exams").doc(id));
      const docs = await adminDb.getAll(...refs, { fieldMask: ["answerRelease", "endTime", "answersPublishedAt"] });
      for (const exam of docs) {
        const data = exam.data();
        if (data) exams.set(exam.id, data);
      }
    }
    const submissions = owned.map((doc) => {
      const data = doc.data();
      const exam = exams.get(String(data.examId));
      const released = exam && configuredReleaseState(exam, data.isTeacherPreview === true).released;
      const revealParts = data.gradingStatus !== "pending" && released;
      const submittedAt = data.submittedAt instanceof Timestamp ? data.submittedAt.toDate().toISOString() : null;
      // Phần không có câu nào thì không trả điểm 0 gây hiểu nhầm.
      const hasPart = (key: "part1" | "part2" | "part3") => {
        const part = data.scores?.[key] as { total?: unknown; details?: unknown } | undefined;
        return part ? (key === "part2" ? !Array.isArray(part.details) || part.details.length > 0 : part.total !== 0) : true;
      };
      const score = (key: string) => typeof data.scores?.[key] === "number" ? data.scores[key] as number : null;
      return {
        id: doc.id,
        examId: data.examId ?? "",
        examTitle: data.examTitle ?? "Bài thi không có tên",
        submittedAt,
        scores: {
          p1: revealParts && hasPart("part1") ? score("p1") : null,
          p2: revealParts && hasPart("part2") ? score("p2") : null,
          p3: revealParts && hasPart("part3") ? score("p3") : null,
          p4: revealParts && data.gradingStatus === "graded" ? score("p4") : null,
          total: data.gradingStatus === "pending" ? 0 : score("total") ?? 0,
        },
        gradingStatus: data.gradingStatus === "pending" || data.gradingStatus === "graded" ? data.gradingStatus : null,
        aiGrading: data.gradingStatus === "pending" && Boolean(data.autoGradeDueAt),
        isTeacherPreview: data.isTeacherPreview === true,
        rates: revealParts ? partRates([data.scores]) : [],
      };
    }).sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
    sweepAutoGradesInBackground();
    return NextResponse.json({ submissions }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET submission history failed:", error);
    return NextResponse.json({ error: "HISTORY_LOAD_FAILED" }, { status: 500 });
  }
}
