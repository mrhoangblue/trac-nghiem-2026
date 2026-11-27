import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/verifyAuth";
import { createR2UploadUrl, getR2Status } from "@/lib/r2Storage";

export const runtime = "nodejs";

const LEARNING_EXTENSIONS = new Set(["pdf", "doc", "docx", "ppt", "pptx", "png", "jpg", "jpeg", "webp", "svg"]);
const EXAM_EXTENSIONS = new Set(["docx", "pdf", "tex"]);
const EXAM_IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "svg"]);
const COURSE_IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp"]);
const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  tex: "text/x-tex",
};

export async function POST(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }
    const body = (await request.json()) as {
      fileName?: string;
      contentType?: string;
      size?: number;
      folder?: "exam-imports" | "exam-assets" | "learning-materials" | "course-assets";
    };
    const fileName = body.fileName?.trim() ?? "";
    const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
    const folder = body.folder;
    const maxSize = folder === "exam-imports"
      ? 25 * 1024 * 1024
      : folder === "exam-assets" || folder === "course-assets"
        ? 8 * 1024 * 1024
        : 100 * 1024 * 1024;
    const allowed = folder === "exam-imports"
      ? EXAM_EXTENSIONS
      : folder === "exam-assets"
        ? EXAM_IMAGE_EXTENSIONS
        : folder === "course-assets"
          ? COURSE_IMAGE_EXTENSIONS
          : LEARNING_EXTENSIONS;
    if (!(folder === "exam-imports" || folder === "exam-assets" || folder === "learning-materials" || folder === "course-assets") || !fileName || !allowed.has(extension)) {
      return NextResponse.json({ error: "FILE_TYPE_UNSUPPORTED" }, { status: 415 });
    }
    if (!Number.isFinite(body.size) || Number(body.size) <= 0 || Number(body.size) > maxSize) {
      return NextResponse.json({ error: "FILE_SIZE_INVALID" }, { status: 413 });
    }

    const status = getR2Status();
    if (!status.configured || (folder !== "exam-imports" && !status.publicAccessConfigured)) {
      return NextResponse.json(
        { error: "R2_NOT_READY", missing: status.missing, needsPublicBaseUrl: !status.publicAccessConfigured },
        { status: 503 },
      );
    }

    const signed = await createR2UploadUrl({
      fileName,
      contentType: CONTENT_TYPES[extension] ?? "application/octet-stream",
      folder,
      metadata: { uploadedBy: authUser.uid },
    });
    return NextResponse.json({ ...signed, contentType: CONTENT_TYPES[extension] ?? "application/octet-stream" });
  } catch (error) {
    console.error("R2 presign failed:", error);
    return NextResponse.json({ error: "PRESIGN_FAILED" }, { status: 500 });
  }
}
