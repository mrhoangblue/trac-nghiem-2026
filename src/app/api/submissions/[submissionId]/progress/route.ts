import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { submissionDeadline } from "@/lib/attemptSubmission";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import { isLateAttempt } from "@/utils/attemptDeadline";
import { readSheetId } from "@/utils/paperSheet";

export const runtime = "nodejs";

const ProgressBody = z.object({
  answersJson: z.string().max(500_000),
  sheet: z.object({ sbd: z.string().max(8), ma: z.string().max(4) }).optional(),
  currentQuestionIndex: z.number().int().min(0).max(299),
  activityLog: z.array(z.unknown()).max(500).optional(),
  questionTimings: z.array(z.unknown()).max(500).optional(),
  totalElapsedSeconds: z.number().min(0).max(7 * 24 * 60 * 60).optional(),
  idleBeforeSubmitSeconds: z.number().min(0).max(7 * 24 * 60 * 60).optional(),
  lastInteractionAtSeconds: z.number().min(0).max(7 * 24 * 60 * 60).optional(),
});

/** Lưu đáp án đang làm. Quá hạn thì từ chối: bài nộp trễ được chấm theo bản lưu này. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ submissionId: string }> }) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const parsed = ProgressBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });

    const { submissionId } = await params;
    const ref = adminDb.collection("submissions").doc(submissionId);
    const data = (await ref.get()).data();
    const owned = data
      && String(data.studentEmail ?? "").toLowerCase() === authUser.email.toLowerCase()
      && (!data.uid || data.uid === authUser.uid);
    if (!owned) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const [examSnapshot] = await adminDb.getAll(adminDb.collection("exams").doc(String(data.examId)), { fieldMask: ["duration", "endTime"] });

    const staff = ["admin", "mod"].includes(authUser.role);
    const saved = await adminDb.runTransaction(async (transaction) => {
      const fresh = (await transaction.get(ref)).data();
      if (fresh?.status !== "IN_PROGRESS") return false;
      if (!staff && isLateAttempt(submissionDeadline(examSnapshot?.data() ?? {}, fresh), Date.now())) return false;
      transaction.update(ref, { ...parsed.data, ...(parsed.data.sheet ? { sheet: readSheetId(parsed.data.sheet) } : {}), lastActivityAt: FieldValue.serverTimestamp() });
      return true;
    });
    return saved ? NextResponse.json({ success: true }) : NextResponse.json({ error: "ATTEMPT_OVER" }, { status: 409 });
  } catch (error) {
    console.error("PUT submission progress failed:", error);
    return NextResponse.json({ error: "SAVE_FAILED" }, { status: 500 });
  }
}
