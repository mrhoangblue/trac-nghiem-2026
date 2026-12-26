"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Plus } from "lucide-react";
import FormDialog from "@/components/FormDialog";
import { Field, inputClass } from "@/components/exam-editor/EditorKit";
import { selectClassTab, useClassTabParam } from "@/components/classroom/ClassTabs";
import TeacherAssignments from "@/components/classroom/TeacherAssignments";
import StudentAssignments from "@/components/classroom/StudentAssignments";
import { useAuth } from "@/lib/AuthContext";
import type { AssignmentFileView, ClassAnnouncementView, ClassAssignmentView } from "@/utils/classroomTypes";

interface Props {
  classId: string;
  teacherMode?: boolean;
  section: "announcements" | "assignments";
  /** Gọi sau khi học sinh nộp bài để số "việc cần làm" của lớp cập nhật theo. */
  onSubmitted?: () => void;
}

interface ActivityResponse {
  viewerRole: "teacher" | "student";
  announcements: ClassAnnouncementView[];
  assignments: ClassAssignmentView[];
  /** Chỉ giáo viên: AI tự chấm nháp khi học sinh nộp bài tập. */
  aiAutoGrade?: boolean;
  aiAutoPublish?: boolean;
  aiConfigured?: boolean;
}

function formatDate(value: string | null): string {
  if (!value) return "Không giới hạn";
  return new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

export default function ClassActivityHub({ classId, teacherMode = false, section, onSubmitted }: Props) {
  const { user } = useAuth();
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [allNews, setAllNews] = useState(false);
  const [announcement, setAnnouncement] = useState({ title: "", body: "" });
  const writing = useClassTabParam("bai") === "thong-bao";

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/activity?section=${section}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json() as ActivityResponse & { error?: string };
      if (!response.ok) throw new Error(section === "assignments" ? "Chưa tải được bài tập. Kiểm tra mạng rồi thử lại." : "Chưa tải được thông báo của lớp. Kiểm tra mạng rồi thử lại.");
      setData(payload);
      return payload;
    } catch (loadError) {
      setError(loadError instanceof TypeError || !(loadError instanceof Error) ? "Chưa tải được. Kiểm tra mạng rồi thử lại." : loadError.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [classId, user, section]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const uploadFile = async (file: File, purpose: "assignment" | "submission", assignmentId?: string): Promise<AssignmentFileView> => {
    if (!user) throw new Error("Phiên đăng nhập đã hết hạn.");
    const token = await user.getIdToken();
    const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/activity/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ purpose, assignmentId, fileName: file.name, size: file.size }),
    });
    const payload = await response.json() as { key?: string; uploadUrl?: string; contentType?: string; serverFallbackMaxBytes?: number; error?: string };
    if (!response.ok || !payload.key || !payload.uploadUrl || !payload.contentType) {
      const messages: Record<string, string> = {
        PDF_REQUIRED: "Đề bài giáo viên giao phải là file PDF.",
        FILE_TYPE_UNSUPPORTED: "Bài nộp chỉ nhận PDF, PNG, JPG hoặc WebP.",
        FILE_SIZE_INVALID: "Mỗi file phải nhỏ hơn 25 MB.",
        ASSIGNMENT_CLOSED: "Bài tập đã hết hạn hoặc đã khóa.",
      };
      throw new Error(messages[payload.error ?? ""] ?? "Chưa tải lên được. Kiểm tra mạng rồi thử lại.");
    }
    try {
      const uploadResponse = await fetch(payload.uploadUrl, { method: "PUT", headers: { "Content-Type": payload.contentType }, body: file });
      if (!uploadResponse.ok) throw new Error(`R2_UPLOAD_${uploadResponse.status}`);
      return { key: payload.key, name: file.name, contentType: payload.contentType, size: file.size };
    } catch (directUploadError) {
      const fallbackLimit = payload.serverFallbackMaxBytes ?? 0;
      if (file.size > fallbackLimit) {
        console.error("Direct assignment upload failed:", directUploadError);
        throw new Error(purpose === "submission" ? "Chưa tải lên được. Kiểm tra mạng rồi thử lại." : "R2 đang chặn upload trực tiếp từ tên miền này. File lớn hơn 4 MB cần thêm tên miền website vào CORS của bucket R2.");
      }

      const formData = new FormData();
      formData.set("file", file);
      formData.set("purpose", purpose);
      if (assignmentId) formData.set("assignmentId", assignmentId);
      const fallbackResponse = await fetch(`/api/classes/${encodeURIComponent(classId)}/activity/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const fallback = await fallbackResponse.json().catch(() => null) as { key?: string; contentType?: string; error?: string } | null;
      if (!fallbackResponse.ok || !fallback?.key || !fallback.contentType) {
        const fallbackMessages: Record<string, string> = {
          DIRECT_UPLOAD_REQUIRED: "File lớn hơn 4 MB cần upload trực tiếp; hãy thêm tên miền website vào CORS của bucket R2.",
          R2_NOT_READY: "R2 chưa được cấu hình đầy đủ trên máy chủ.",
          UPLOAD_PREPARE_FAILED: "Máy chủ chưa thể upload file lên R2.",
        };
        if (purpose === "submission") throw new Error("Chưa tải lên được. Kiểm tra mạng rồi thử lại.");
        throw new Error(fallbackMessages[fallback?.error ?? ""] ?? "Không thể upload file bài tập lên R2.");
      }
      return { key: fallback.key, name: file.name, contentType: fallback.contentType, size: file.size };
    }
  };

  const mutate = async (method: "POST" | "PATCH", body: Record<string, unknown>) => {
    if (!user) return;
    setSaving(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/activity`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) {
        const messages: Record<string, string> = { ASSIGNMENT_CLOSED: "Bài tập đã hết hạn hoặc giáo viên đã khóa nhận bài." };
        throw new Error(messages[payload?.error ?? ""] ?? (body.action === "submit_assignment" ? "Chưa nộp được bài. Ảnh của em vẫn còn đây, em bấm Nộp lại lần nữa." : "Không thể lưu thay đổi."));
      }
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Không thể lưu thay đổi.");
      throw saveError;
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <div className="rounded-3xl border border-gray-200 bg-white px-6 py-10 text-center text-sm font-semibold text-gray-500">Đang tải thông báo và bài tập…</div>;
  if (!data) return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4 text-sm font-semibold text-danger-700"><p>{error || "Chưa tải được."}</p><button type="button" onClick={() => void load()} className="min-h-11 rounded-xl border border-danger-200 bg-white px-4">Thử lại</button></div>;
  const isTeacher = teacherMode && data.viewerRole === "teacher";

  if (section === "assignments" && !isTeacher) {
    return (
      <section aria-labelledby="assignment-heading">
        <h2 id="assignment-heading" className="sr-only">Bài tập</h2>
        <StudentAssignments classId={classId} assignments={data.assignments} saving={saving} error={error} reload={async () => Boolean(await load())}
          upload={(file, assignmentId) => uploadFile(file, "submission", assignmentId)}
          submit={async (assignmentId, files, note) => { await mutate("POST", { action: "submit_assignment", assignmentId, files, note }); onSubmitted?.(); }} />
      </section>
    );
  }

  if (section === "assignments") {
    return <TeacherAssignments classId={classId} assignments={data.assignments} saving={saving} error={error} reload={async () => (await load())?.assignments ?? null} mutate={async (method, body) => { await mutate(method, body); onSubmitted?.(); }}
      upload={(file) => uploadFile(file, "assignment")}
      ai={{ configured: Boolean(data.aiConfigured), grade: Boolean(data.aiAutoGrade), publish: Boolean(data.aiAutoPublish) }} />;
  }

  const closeForm = () => selectClassTab("overview");
  return (
    <section id="class-announcements" aria-labelledby="announcement-heading" className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-[var(--shadow-soft)]">
      <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-3.5">
        <h2 id="announcement-heading" className="flex items-center gap-2.5 font-display text-base font-extrabold text-gray-900"><Bell size={18} aria-hidden="true" className="text-amber-600" />Thông báo của lớp</h2>
        {isTeacher && <button type="button" onClick={() => selectClassTab("overview", "thong-bao")} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50"><Plus size={16} aria-hidden="true" />Đăng</button>}
      </div>
      <div className="divide-y divide-gray-100">
        {(allNews ? data.announcements : data.announcements.slice(0, 3)).map((item) => (
          <article key={item.id} className="px-5 py-3.5">
            <h3 className="text-[15px] font-bold leading-6 text-gray-900">{item.title}</h3>
            {item.body && <p className="mt-0.5 whitespace-pre-wrap text-sm leading-6 text-gray-700">{item.body}</p>}
            <p className="mt-1 text-xs text-gray-500">{formatDate(item.createdAt)}</p>
          </article>
        ))}
        {data.announcements.length === 0 && <p className="px-5 py-8 text-center text-sm text-gray-600">Chưa có thông báo nào.</p>}
        {data.announcements.length > 3 && <button type="button" onClick={() => setAllNews((value) => !value)} aria-expanded={allNews} className="min-h-12 w-full text-sm font-semibold text-brand-700 hover:bg-gray-50">{allNews ? "Thu gọn" : `Xem thêm ${data.announcements.length - 3} thông báo`}</button>}
      </div>
      {isTeacher && writing && (
        <FormDialog title="Đăng thông báo" description="Cả lớp nhận được trong mục thông báo của web." submitLabel="Đăng cho lớp" busyLabel="Đang đăng…" busy={saving} disabled={!announcement.title.trim()} error={error} onClose={closeForm}
          onSubmit={() => void mutate("POST", { action: "create_announcement", ...announcement }).then(() => { setAnnouncement({ title: "", body: "" }); closeForm(); }).catch(() => undefined)}>
          <Field label="Tiêu đề" htmlFor="announcement-title"><input id="announcement-title" data-autofocus required maxLength={160} value={announcement.title} onChange={(event) => setAnnouncement({ ...announcement, title: event.target.value })} placeholder="Ví dụ: Thứ 7 học bù lúc 8 giờ" className={`${inputClass} h-12 text-base`} /></Field>
          <Field label="Nội dung" optional htmlFor="announcement-body"><textarea id="announcement-body" rows={5} maxLength={3000} value={announcement.body} onChange={(event) => setAnnouncement({ ...announcement, body: event.target.value })} className={`${inputClass} resize-y py-2.5 leading-6`} /></Field>
        </FormDialog>
      )}
    </section>
  );
}
