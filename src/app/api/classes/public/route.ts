import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";

export const runtime = "nodejs";

/**
 * Thông tin công khai tối thiểu của lớp cho người ĐANG ĐĂNG NHẬP nhưng chưa là thành viên
 * (trang tham gia bằng liên kết, tìm giáo viên). Không trả mã lớp hay danh sách học sinh.
 *   ?classId=…   → một lớp (kể cả lớp đã đóng, kèm cờ isActive)
 *   ?teacherId=… → các lớp đang mở của giáo viên
 */
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const classId = request.nextUrl.searchParams.get("classId")?.trim() ?? "";
    const teacherId = request.nextUrl.searchParams.get("teacherId")?.trim() ?? "";
    const summarize = (id: string, data: FirebaseFirestore.DocumentData) => ({
      id,
      name: String(data.name ?? "Lớp học"),
      teacherName: String(data.teacherName ?? ""),
      studentCount: Array.isArray(data.studentIds) ? data.studentIds.length : 0,
      isActive: data.isActive === true,
    });

    if (classId) {
      const snapshot = await adminDb.collection("classes").doc(classId).get();
      if (!snapshot.exists) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      const data = snapshot.data() ?? {};
      const isMember = Array.isArray(data.studentIds) && data.studentIds.includes(authUser.uid);
      return NextResponse.json({ class: { ...summarize(snapshot.id, data), isMember } }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (teacherId) {
      const snapshot = await adminDb.collection("classes").where("teacherId", "==", teacherId).where("isActive", "==", true).get();
      return NextResponse.json({ classes: snapshot.docs.map((item) => summarize(item.id, item.data())) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  } catch (error) {
    console.error("GET /api/classes/public failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}
