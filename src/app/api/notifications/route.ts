import { Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { sweepAutoGradesInBackground } from "@/lib/essayGrading";
import { adminDb } from "@/lib/firebaseAdmin";
import { pushConfigured } from "@/lib/notifications";
import { verifyAuth } from "@/lib/verifyAuth";

export const runtime = "nodejs";
export const maxDuration = 300;

const LIMIT = 30;

/** Thông báo mới nhất của người đang đăng nhập và số thông báo chưa đọc. */
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    // Lọc theo userId rồi sắp xếp trong bộ nhớ để không cần composite index.
    const snapshot = await adminDb.collection("notifications").where("userId", "==", authUser.uid).get();
    const items = snapshot.docs.map((document) => {
      const data = document.data();
      return {
        id: document.id,
        type: String(data.type ?? ""),
        title: String(data.title ?? ""),
        body: String(data.body ?? ""),
        url: typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") && !data.url.includes("\\") ? data.url : "/",
        read: data.read === true,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : null,
      };
    }).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    // Dọn thông báo cũ để mỗi người không tích quá nhiều tài liệu.
    const stale = snapshot.docs
      .map((document) => ({ ref: document.ref, at: document.data().createdAt instanceof Timestamp ? document.data().createdAt.toMillis() : 0 }))
      .sort((a, b) => b.at - a.at)
      .slice(100);
    if (stale.length > 0) {
      const batch = adminDb.batch();
      stale.slice(0, 400).forEach((item) => batch.delete(item.ref));
      await batch.commit().catch(() => undefined);
    }
    // Trang nào mở cũng hỏi chuông định kỳ, nên đây là nhịp để nhặt bài hết giờ chờ AI chấm.
    sweepAutoGradesInBackground();
    return NextResponse.json({
      items: items.slice(0, LIMIT),
      unread: items.filter((item) => !item.read).length,
      pushConfigured: pushConfigured(),
      vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET notifications failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}

/** Đánh dấu đã đọc: một thông báo (id), vài thông báo (ids) hoặc tất cả. */
export async function PATCH(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const body = await request.json().catch(() => null) as { id?: unknown; ids?: unknown } | null;
    if (body?.id !== undefined && (typeof body.id !== "string" || !/^[A-Za-z0-9]{1,200}$/.test(body.id))) {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    if (!body || Array.isArray(body) || typeof body !== "object") return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    const ids = body.ids;
    if (ids !== undefined) {
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || !ids.every((value) => typeof value === "string" && /^[A-Za-z0-9]{1,200}$/.test(value))) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      const found = await adminDb.getAll(...[...new Set(ids as string[])].map((value) => adminDb.collection("notifications").doc(value)));
      const mine = found.filter((document) => document.data()?.userId === authUser.uid && document.data()?.read !== true);
      if (mine.length > 0) {
        const batch = adminDb.batch();
        mine.forEach((document) => batch.update(document.ref, { read: true }));
        await batch.commit();
      }
      return NextResponse.json({ success: true });
    }
    const id = typeof body.id === "string" ? body.id : "";
    if (id) {
      const ref = adminDb.collection("notifications").doc(id);
      const snapshot = await ref.get();
      if (!snapshot.exists || snapshot.data()?.userId !== authUser.uid) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      await ref.update({ read: true });
      return NextResponse.json({ success: true });
    }
    const snapshot = await adminDb.collection("notifications").where("userId", "==", authUser.uid).get();
    const unread = snapshot.docs.filter((document) => document.data().read !== true).slice(0, 400);
    if (unread.length > 0) {
      const batch = adminDb.batch();
      unread.forEach((document) => batch.update(document.ref, { read: true }));
      await batch.commit();
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH notifications failed:", error);
    return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });
  }
}
