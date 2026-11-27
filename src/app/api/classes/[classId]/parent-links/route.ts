import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { createParentLink, revokeParentLinks } from "@/lib/parentReport";
import { SITE_URL } from "@/lib/seo";
import { verifyAuth } from "@/lib/verifyAuth";

export const runtime = "nodejs";
type Params = { params: Promise<{ classId: string }> };

async function authorize(request: NextRequest, { params }: Params) {
  const authUser = await verifyAuth(request);
  if (!authUser) return { error: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) } as const;
  const { classId } = await params;
  const snapshot = await adminDb.collection("classes").doc(classId).get();
  if (!snapshot.exists) return { error: NextResponse.json({ error: "NOT_FOUND" }, { status: 404 }) } as const;
  if (snapshot.data()?.teacherId !== authUser.uid && authUser.role !== "admin") return { error: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) } as const;
  return { authUser, classId, classData: snapshot.data() ?? {} } as const;
}

async function studentFrom(request: NextRequest, classData: FirebaseFirestore.DocumentData): Promise<string | null> {
  const body = await request.json().catch(() => null) as { studentId?: unknown } | null;
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  return studentId && Array.isArray(classData.studentIds) && classData.studentIds.includes(studentId) ? studentId : null;
}

/** Tạo link báo cáo mới cho một học sinh của lớp (link cũ của học sinh đó bị thu hồi). */
export async function POST(request: NextRequest, route: Params) {
  try {
    const context = await authorize(request, route);
    if ("error" in context) return context.error;
    const studentId = await studentFrom(request, context.classData);
    if (!studentId) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    const { token, expiresAtMillis } = await createParentLink({ classId: context.classId, studentId, createdBy: context.authUser.uid });
    return NextResponse.json({ url: `${SITE_URL}/phu-huynh/${token}`, expiresAtMillis }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POST parent link failed:", error);
    return NextResponse.json({ error: "CREATE_FAILED" }, { status: 500 });
  }
}

/** Thu hồi mọi link báo cáo của một học sinh. */
export async function DELETE(request: NextRequest, route: Params) {
  try {
    const context = await authorize(request, route);
    if ("error" in context) return context.error;
    const studentId = await studentFrom(request, context.classData);
    if (!studentId) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    await revokeParentLinks(context.classId, studentId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE parent link failed:", error);
    return NextResponse.json({ error: "REVOKE_FAILED" }, { status: 500 });
  }
}
