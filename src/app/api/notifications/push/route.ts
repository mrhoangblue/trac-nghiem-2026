import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { pushConfigured, subscriptionDocId, validPushEndpoint } from "@/lib/notifications";
import { verifyAuth } from "@/lib/verifyAuth";

export const runtime = "nodejs";

const MAX_DEVICES_PER_USER = 10;
const subscribeBody = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(10).max(100) }),
});

/** Đăng ký nhận thông báo đẩy cho thiết bị/trình duyệt hiện tại. */
export async function POST(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    if (!pushConfigured()) return NextResponse.json({ error: "PUSH_NOT_CONFIGURED" }, { status: 503 });
    const parsed = subscribeBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !validPushEndpoint(parsed.data.endpoint)) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });

    const existing = await adminDb.collection("push_subscriptions").where("userId", "==", authUser.uid).get();
    const id = subscriptionDocId(parsed.data.endpoint);
    if (existing.size >= MAX_DEVICES_PER_USER && !existing.docs.some((document) => document.id === id)) {
      // Quá số thiết bị: bỏ đăng ký cũ nhất.
      const oldest = [...existing.docs].sort((a, b) => (a.data().createdAt?.toMillis?.() ?? 0) - (b.data().createdAt?.toMillis?.() ?? 0))[0];
      await oldest.ref.delete();
    }
    await adminDb.collection("push_subscriptions").doc(id).set({
      userId: authUser.uid,
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      createdAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error("POST push subscription failed:", error);
    return NextResponse.json({ error: "SUBSCRIBE_FAILED" }, { status: 500 });
  }
}

/** Huỷ nhận thông báo đẩy trên thiết bị hiện tại. */
export async function DELETE(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const body = await request.json().catch(() => null) as { endpoint?: unknown } | null;
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    if (!endpoint) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    const ref = adminDb.collection("push_subscriptions").doc(subscriptionDocId(endpoint));
    const snapshot = await ref.get();
    if (snapshot.exists && snapshot.data()?.userId === authUser.uid) await ref.delete();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE push subscription failed:", error);
    return NextResponse.json({ error: "UNSUBSCRIBE_FAILED" }, { status: 500 });
  }
}
