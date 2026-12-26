import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import { examStatus } from "@/lib/examAccess";
import { loadStudentResults } from "@/lib/examResults";
import { canRetake } from "@/utils/examCatalog";
import { isClassOnly } from "@/utils/examAudience";
import { partCountsFromDoc } from "@/utils/examStructure";

// List cards never need question text, answer keys, LaTeX or R2 source files.
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const [snapshot, results] = await Promise.all([adminDb.collection("exams").select("title", "description", "questionCount", "gradeLevel", "examType", "coverImageUrl", "duration", "requiresPassword", "targetType", "targetClassIds", "part1Count", "part2Count", "part3Count", "part4Count", "moderation", "startTime", "endTime", "maxRetries").get(),
      // Không có kết quả cũ thì kho đề vẫn phải mở được.
      loadStudentResults(user.uid, user.email ?? "").catch((error) => { console.error("Catalog results failed:", error); return null; }),
    ]);
    // The public catalog only lists public exams. Class-only exams are reached
    // from the class page, for students and teachers alike.
    const visible = snapshot.docs.filter((item) => {
      const data = item.data();
      return !isClassOnly(data.targetType, data.targetClassIds) && data.moderation?.hidden !== true;
    });
    const exams = await Promise.all(visible.map(async (item) => {
      const data = item.data();
      let questionCount = Number(data.questionCount);
      // Older documents predate the summary field; retain their displayed count.
      if (!Number.isFinite(questionCount)) {
        const legacy = (await item.ref.get()).data();
        questionCount = Array.isArray(legacy?.questions) ? legacy.questions.length : 0;
      }
      const result = results?.get(item.id);
      return {
        status: examStatus(data.startTime, data.endTime),
        submissionId: result?.latestSubmissionId || null, total: result?.latestTotal ?? null,
        canRetake: Boolean(result) && canRetake(examStatus(data.startTime, data.endTime), Number(data.maxRetries ?? 1), result?.attempts ?? 0),
        id: item.id, title: String(data.title ?? "Bài thi không có tên"),
        description: String(data.description ?? ""), questionCount,
        gradeLevel: data.gradeLevel ?? null, examType: data.examType ?? null,
        coverImageUrl: data.coverImageUrl ?? null, duration: Number(data.duration ?? 90),
        requiresPassword: Boolean(data.requiresPassword),
        partCounts: partCountsFromDoc(data),
      };
    }));
    return NextResponse.json({ exams }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET exam catalog failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}
