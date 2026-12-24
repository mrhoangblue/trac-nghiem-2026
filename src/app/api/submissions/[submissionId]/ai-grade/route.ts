import { NextRequest, NextResponse } from "next/server";
import { AiGradingError, aiGradingConfigured } from "@/lib/aiGrading";
import { ESSAY_AI_COLLECTION, EssayGradingError, runEssayAiGrading, storedEssayAiResult } from "@/lib/essayGrading";
import { loadSubmissionForUser } from "@/lib/essaySubmission";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import type { HoldReason } from "@/utils/autoGradeDecision";

export const runtime = "nodejs";
export const maxDuration = 300;

async function loadForGrader(request: NextRequest, submissionId: string) {
  const authUser = await verifyAuth(request);
  if (!authUser?.email) return { error: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) } as const;
  const loaded = await loadSubmissionForUser(submissionId, authUser);
  if (!loaded?.isGrader) return { error: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) } as const;
  return { authUser, loaded } as const;
}

/** Kết quả chấm AI đã lưu của một bài (null nếu chưa chấm). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ submissionId: string }> }) {
  try {
    const { submissionId } = await params;
    const context = await loadForGrader(request, submissionId);
    if ("error" in context) return context.error;
    const stored = (await adminDb.collection(ESSAY_AI_COLLECTION).doc(submissionId).get()).data();
    const heldReasons = context.loaded.data.gradingStatus === "pending" && Array.isArray(stored?.autoHeld?.reasons) ? stored.autoHeld.reasons as HoldReason[] : [];
    return NextResponse.json({ configured: aiGradingConfigured(), result: storedEssayAiResult(stored), heldReasons });
  } catch (error) {
    console.error("GET ai-grade failed:", error);
    return NextResponse.json({ error: "AI_GRADE_LOAD_FAILED" }, { status: 500 });
  }
}

/** Giáo viên tác giả đề hoặc admin yêu cầu AI chấm nháp phần tự luận của một bài. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ submissionId: string }> }) {
  const { submissionId } = await params;
  try {
    const context = await loadForGrader(request, submissionId);
    if ("error" in context) return context.error;
    const { authUser, loaded: { data, exam } } = context;
    if (data.status !== "COMPLETED" || (data.gradingStatus !== "pending" && data.gradingStatus !== "graded")) {
      return NextResponse.json({ error: "NOT_GRADABLE" }, { status: 409 });
    }
    const result = await runEssayAiGrading({ submissionId, data, exam, requestedBy: authUser.email });
    if (!result) return NextResponse.json({ error: "ALREADY_RUNNING" }, { status: 409 });
    return NextResponse.json({ result });
  } catch (error) {
    if (error instanceof EssayGradingError) return NextResponse.json({ error: error.code }, { status: 409 });
    if (error instanceof AiGradingError) {
      console.error("AI grading failed:", error.message);
      const status = error.code === "RATE_LIMITED" ? 429 : error.code === "FILES_TOO_LARGE" ? 413 : error.code === "AI_NOT_CONFIGURED" ? 503 : 502;
      return NextResponse.json({ error: error.code }, { status });
    }
    console.error("POST ai-grade failed:", error);
    return NextResponse.json({ error: "AI_GRADE_FAILED" }, { status: 500 });
  }
}
