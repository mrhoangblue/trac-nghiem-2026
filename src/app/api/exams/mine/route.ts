import { Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import { examQuestionCount } from "@/lib/examSummaryQuery";
import type { StaffExamRow } from "@/utils/staffExamRow";

const FIELDS = ["title", "createdAt", "questionCount", "part1Count", "part2Count", "part3Count", "part4Count", "rawLatexSource", "authorEmail", "isShared", "isClonedFromShared", "gradeLevel", "examType", "maxRetries"];

/**
 * Danh sách đề cho giáo viên, chỉ gồm trường hiện ở bảng (không kéo câu hỏi).
 * scope=own: đề của mình; shared: thêm đề được chia sẻ; all: mọi đề (chỉ admin).
 */
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user?.email || !["admin", "mod"].includes(user.role)) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const scope = request.nextUrl.searchParams.get("scope") ?? "own";
    const exams = adminDb.collection("exams");
    const own = exams.where("authorEmail", "==", user.email);
    const queries = scope === "all" && user.role === "admin" ? [exams] : scope === "shared" ? [exams.where("isShared", "==", true), own] : [own];
    const snapshots = await Promise.all(queries.map((query) => query.select(...FIELDS).get()));
    const documents = [...new Map(snapshots.flatMap((snapshot) => snapshot.docs).map((document) => [document.id, document])).values()];
    // Đề cũ lưu mã nguồn ngay trong tài liệu: chỉ những đề đó mới cần đọc thêm một trường.
    const legacy = documents.filter((document) => !document.data().rawLatexSource).map((document) => document.ref);
    const legacySource = new Set(legacy.length > 0
      ? (await adminDb.getAll(...legacy, { fieldMask: ["rawLatex"] })).filter((document) => Boolean(document.data()?.rawLatex)).map((document) => document.id)
      : []);
    const rows: StaffExamRow[] = await Promise.all(documents.map(async (document) => {
      const data = document.data();
      return {
        id: document.id,
        title: String(data.title ?? "Không có tên"),
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : null,
        questionCount: await examQuestionCount(document),
        part1Count: Number(data.part1Count ?? 0),
        part2Count: Number(data.part2Count ?? 0),
        part3Count: Number(data.part3Count ?? 0),
        part4Count: Number(data.part4Count ?? 0),
        hasSource: Boolean(data.rawLatexSource) || legacySource.has(document.id),
        authorEmail: String(data.authorEmail ?? ""),
        isShared: data.isShared === true,
        isClonedFromShared: data.isClonedFromShared === true,
        gradeLevel: typeof data.gradeLevel === "string" ? data.gradeLevel : "",
        examType: typeof data.examType === "string" ? data.examType : "",
        maxRetries: Number(data.maxRetries ?? 1),
      };
    }));
    rows.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    return NextResponse.json({ exams: rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/exams/mine failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}
