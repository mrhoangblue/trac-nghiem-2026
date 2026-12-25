import "server-only";
/**
 * Thông báo cho người dùng qua ba kênh: chuông trong trang (`notifications`),
 * thông báo đẩy của trình duyệt (`push_subscriptions`, Web Push) và email.
 * Cả hai collection chỉ đọc/ghi qua API (luật Firestore chặn client).
 * Gửi thông báo không bao giờ được làm hỏng thao tác chính: người gọi nên bọc catch.
 */
import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import nodemailer from "nodemailer";
import webpush from "web-push";
import { adminDb } from "@/lib/firebaseAdmin";
import type { AuthContextData } from "@/lib/verifyAuth";
import { SITE_URL } from "@/lib/seo";
import { resolveUserSettings } from "@/utils/userSettings";

export type NotificationType =
  | "assignment_new" | "assignment_graded" | "assignment_due" | "assignment_submitted"
  | "announcement" | "exam_new" | "exam_graded" | "essay_review_needed" | "join_request" | "join_approved"
  | "lesson_question" | "lesson_reply";

export interface NotificationInput {
  type: NotificationType;
  title: string;
  body: string;
  /** Đường dẫn trong site (bắt đầu bằng "/") mở khi bấm vào thông báo. */
  url: string;
  classId?: string;
}

const MAX_RECIPIENTS = 500;

export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

const PUSH_HOSTS = new Set([
  "fcm.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com",
  "notify.windows.com",
]);

export function validPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.username && !url.password && !url.port
      && !url.hash && (PUSH_HOSTS.has(url.hostname) || url.hostname.endsWith(".notify.windows.com"));
  } catch {
    return false;
  }
}

export function subscriptionDocId(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex");
}

function chunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size));
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * Chữ hiện trên màn hình khóa: nói rõ việc gì để học sinh muốn mở, nhưng không có
 * tên, điểm hay tên đề vì người khác cầm máy cũng đọc được.
 */
const PUSH_TEXT: Record<NotificationType, { title: string; body: string }> = {
  exam_graded: { title: "Bài của em đã chấm xong", body: "Bấm để xem điểm và nhận xét." },
  assignment_graded: { title: "Bài tập đã chấm xong", body: "Bấm để xem điểm và nhận xét." },
  assignment_new: { title: "Có bài tập mới", body: "Bấm để xem đề và hạn nộp." },
  assignment_due: { title: "Sắp hết hạn nộp bài", body: "Còn dưới 24 giờ. Bấm để nộp bài." },
  exam_new: { title: "Có bài thi mới", body: "Bấm để vào làm bài." },
  announcement: { title: "Lớp có thông báo mới", body: "Bấm để đọc." },
  join_approved: { title: "Em đã được vào lớp", body: "Bấm để mở lớp học." },
  assignment_submitted: { title: "Có bài nộp mới", body: "Bấm để xem bài làm." },
  essay_review_needed: { title: "Có bài cần thầy cô chấm", body: "Bấm để mở màn chấm." },
  lesson_question: { title: "Học sinh vừa hỏi bài", body: "Bấm để xem và trả lời." },
  lesson_reply: { title: "Câu hỏi của em có trả lời", body: "Bấm để đọc." },
  join_request: { title: "Có yêu cầu vào lớp", body: "Bấm để duyệt." },
};

const safePath = (url: string) => url.startsWith("/") && !url.startsWith("//") && !url.includes("\\");

async function sendPush(userIds: string[], input: NotificationInput): Promise<void> {
  if (!pushConfigured()) return;
  webpush.setVapidDetails(SITE_URL, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const snapshots = await Promise.all(chunks(userIds, 30).map((group) => adminDb.collection("push_subscriptions").where("userId", "in", group).get()));
  const payload = JSON.stringify({ ...PUSH_TEXT[input.type], url: input.url, tag: `${input.type}:${input.url}`.slice(0, 200) });
  await Promise.allSettled(snapshots.flatMap((snapshot) => snapshot.docs).map(async (document) => {
    const data = document.data();
    if (typeof data.endpoint !== "string" || !validPushEndpoint(data.endpoint)) return;
    try {
      await webpush.sendNotification({ endpoint: String(data.endpoint), keys: { p256dh: String(data.keys?.p256dh), auth: String(data.keys?.auth) } }, payload, { TTL: 24 * 60 * 60, timeout: 10_000 });
    } catch (error) {
      // Trình duyệt đã huỷ đăng ký: dọn bản ghi để không gửi lại.
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await document.ref.delete().catch(() => undefined);
    }
  }));
}

async function sendEmail(userIds: string[], input: NotificationInput): Promise<void> {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) return;
  const snapshots = await Promise.all(chunks(userIds, 300).map((group) => adminDb.getAll(...group.map((id) => adminDb.collection("users").doc(id)))));
  // Email báo điểm theo đúng công tắc "Nhận email kết quả" ở trang Tài khoản; chuông và thông báo đẩy vẫn gửi.
  const isResult = input.type === "exam_graded" || input.type === "assignment_graded";
  const wanted = snapshots.flat().filter((snapshot) => !isResult || resolveUserSettings(snapshot.data()?.settings).resultEmail);
  const emails = [...new Set(wanted.map((snapshot) => String(snapshot.data()?.email ?? "")).filter((email) => /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(email)))];
  if (emails.length === 0) return;
  const transporter = nodemailer.createTransport({ service: "gmail", auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS } });
  const link = `${SITE_URL}${input.url}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1f2937">
<h2 style="margin:0 0 12px;font-size:18px;color:#4338ca">${escapeHtml(input.title)}</h2>
<p style="margin:0 0 20px;font-size:14px;line-height:22px;white-space:pre-line">${escapeHtml(input.body)}</p>
<a href="${escapeHtml(link)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px;font-weight:bold">Mở trên website</a>
</div>`;
  // Người nhận để ở BCC: học sinh không thấy email của nhau.
  await Promise.allSettled(chunks(emails, 50).map((group) => transporter.sendMail({
    from: `"${process.env.EMAIL_FROM_NAME ?? "Hệ thống Ôn tập Toán"}" <${process.env.EMAIL_USER}>`,
    bcc: group,
    subject: input.title.slice(0, 150),
    html,
  })));
}

/** Ghi thông báo vào chuông của từng người, gửi thông báo đẩy và (nếu bật) email. */
export async function notifyUsers(userIds: string[], input: NotificationInput, options: { email?: boolean } = {}): Promise<void> {
  const recipients = [...new Set(userIds.filter((id) => typeof id === "string" && id))].slice(0, MAX_RECIPIENTS);
  if (recipients.length === 0 || !safePath(input.url)) return;
  for (const group of chunks(recipients, 400)) {
    const batch = adminDb.batch();
    group.forEach((userId) => batch.set(adminDb.collection("notifications").doc(), {
      userId,
      type: input.type,
      title: input.title.slice(0, 200),
      body: input.body.slice(0, 500),
      url: input.url,
      ...(input.classId ? { classId: input.classId } : {}),
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    }));
    await batch.commit();
  }
  await Promise.allSettled([
    sendPush(recipients, input).catch((error) => console.error("Push notification failed:", error instanceof Error ? error.message : error)),
    options.email ? sendEmail(recipients, input).catch((error) => console.error("Email notification failed:", error instanceof Error ? error.message : error)) : Promise.resolve(),
  ]);
}

/** Học sinh đang ở trong lớp (để báo tin cho cả lớp). */
export async function classStudentIds(classId: string, sender: AuthContextData): Promise<string[]> {
  const snapshot = await adminDb.collection("classes").doc(classId).get();
  const data = snapshot.data();
  if (!data || (data.teacherId !== sender.uid && sender.role !== "admin")) return [];
  const ids = data.studentIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}
