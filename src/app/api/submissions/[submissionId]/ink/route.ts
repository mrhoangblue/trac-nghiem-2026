import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadSubmissionForUser, millis } from "@/lib/essaySubmission";
import { classAssignmentStorageConfigured, downloadFromR2, uploadToR2 } from "@/lib/r2Storage";
import { verifyAuth } from "@/lib/verifyAuth";
import { INK_MAX_CHARS, acceptsInk, inkObjectKey } from "@/utils/paperInk";

export const runtime = "nodejs";

const InkBody = z.object({ ink: z.string().min(2).max(INK_MAX_CHARS) });

type Params = { params: Promise<{ submissionId: string }> };

/** Nháp trên đề của một lượt làm: chủ bài và giáo viên ra đề (hoặc admin) xem được. */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const { submissionId } = await params;
    const loaded = await loadSubmissionForUser(submissionId, authUser);
    if (!loaded) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    let ink: string | null = null;
    if (loaded.data.hasInk === true && classAssignmentStorageConfigured()) {
      try {
        ink = new TextDecoder().decode(await downloadFromR2(inkObjectKey(submissionId)));
      } catch (error) {
        // Quá 30 ngày: file đã được dọn.
        if ((error as { name?: string }).name !== "NoSuchKey") throw error;
      }
    }
    return NextResponse.json({ ink }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET submission ink failed:", error);
    return NextResponse.json({ error: "INK_LOAD_FAILED" }, { status: 500 });
  }
}

/** Đẩy nháp lên R2. Tách khỏi việc lưu đáp án: lỗi ở đây không ảnh hưởng bài làm. */
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const parsed = InkBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    const { submissionId } = await params;
    const loaded = await loadSubmissionForUser(submissionId, authUser);
    if (!loaded?.isOwner || (loaded.data.uid && loaded.data.uid !== authUser.uid)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (!acceptsInk(loaded.data.status, millis(loaded.data.submittedAt), Date.now())) return NextResponse.json({ error: "ATTEMPT_OVER" }, { status: 409 });
    if (!classAssignmentStorageConfigured()) return NextResponse.json({ error: "STORAGE_NOT_CONFIGURED" }, { status: 501 });
    await uploadToR2({
      body: Buffer.from(parsed.data.ink, "utf8"),
      contentType: "application/json",
      fileName: "ink.json",
      folder: "paper-ink",
      objectKey: inkObjectKey(submissionId),
    });
    if (loaded.data.hasInk !== true) await loaded.ref.update({ hasInk: true });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PUT submission ink failed:", error);
    return NextResponse.json({ error: "INK_SAVE_FAILED" }, { status: 500 });
  }
}
