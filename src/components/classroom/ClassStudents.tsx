"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Loader2, Search, UserMinus, UserPlus, X } from "lucide-react";
import FormDialog from "@/components/FormDialog";
import { Field, inputClass } from "@/components/exam-editor/EditorKit";
import { selectClassTab, useClassTabParam } from "@/components/classroom/ClassTabs";
import { useAuth } from "@/lib/AuthContext";
import { searchStudents } from "@/utils/teacherClass";

export interface StudentRow {
  uid: string;
  fullName: string;
  email: string;
  school?: string;
}

export interface PendingStudent {
  studentId: string;
  studentName: string;
  studentEmail: string;
  status: "pending";
  requestedAt: string | null;
}

/** Gọi API kèm token; token vừa hết hạn thì xin lại một lần. */
export async function fetchWithAuth(user: { getIdToken: (forceRefresh?: boolean) => Promise<string> }, url: string, init: RequestInit = {}) {
  const send = async (forceRefresh: boolean) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${await user.getIdToken(forceRefresh)}`);
    return fetch(url, { ...init, headers });
  };
  const response = await send(false);
  return response.status === 401 ? send(true) : response;
}

const ERRORS: Record<string, string> = {
  STUDENT_NOT_FOUND: "Chưa có tài khoản nào dùng email này. Nhờ em đăng nhập web một lần rồi thêm lại, hoặc gửi em link mời của lớp.",
  STUDENT_ONLY: "Email này không phải tài khoản học sinh.",
  ALREADY_MEMBER: "Em này đã có trong lớp.",
  FULL: "Lớp đã đủ số học sinh tối đa.",
  FORBIDDEN: "Thầy cô không có quyền quản lý lớp này.",
  UNAUTHENTICATED: "Phiên đăng nhập đã hết hạn. Đăng nhập lại nhé.",
};

/** Tab Học sinh: duyệt yêu cầu, tìm và quản lý danh sách lớp. */
export default function ClassStudents({ classId, students, loading, pending, notice, onAdded, onRemoved, onReviewed }: {
  classId: string;
  students: StudentRow[];
  loading: boolean;
  pending: PendingStudent[];
  /** Lỗi khi tải danh sách. */
  notice: string | null;
  onAdded: (student: StudentRow) => void;
  onRemoved: (uid: string) => void;
  onReviewed: (student: PendingStudent, approved: boolean) => void;
}) {
  const { user } = useAuth();
  const adding = useClassTabParam("bai") === "them";
  const [search, setSearch] = useState("");
  const [removing, setRemoving] = useState<StudentRow | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = searchStudents(students, search);

  const call = async (method: "POST" | "PATCH" | "DELETE", body: object, fallback: string) => {
    if (!user) throw new Error(ERRORS.UNAUTHENTICATED);
    const response = await fetchWithAuth(user, `/api/classes/${encodeURIComponent(classId)}/members`, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    if (!response) throw new Error("Mất kết nối. Kiểm tra mạng rồi thử lại.");
    const payload = (await response.json().catch(() => null)) as { error?: string; student?: StudentRow } | null;
    if (!response.ok) throw new Error(ERRORS[payload?.error ?? ""] ?? fallback);
    return payload;
  };
  /** Chạy một việc, giữ lỗi để hiện ngay tại chỗ. */
  const run = async (key: string, work: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try { await work(); } catch (workError) { setError(workError instanceof Error ? workError.message : "Chưa lưu được. Thử lại nhé."); } finally { setBusy(null); }
  };

  const review = (list: PendingStudent[], action: "approve" | "reject", key: string) => run(key, async () => {
    // Từng em một: lớp đầy giữa chừng thì dừng đúng chỗ, em đã duyệt vẫn được giữ.
    for (const student of list) {
      await call("PATCH", { studentId: student.studentId, action }, "Chưa cập nhật được yêu cầu. Thử lại nhé.");
      onReviewed(student, action === "approve");
    }
  });
  const closeAdd = () => { setError(null); selectClassTab("students"); };
  const add = () => run("add", async () => {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error("Email chưa đúng, ví dụ hocsinh@gmail.com.");
    const payload = await call("POST", { email: value }, "Chưa thêm được học sinh. Thử lại nhé.");
    if (!payload?.student) throw new Error("Chưa thêm được học sinh. Thử lại nhé.");
    onAdded(payload.student);
    setEmail("");
    selectClassTab("students");
  });
  const remove = (student: StudentRow) => run("remove", async () => {
    await call("DELETE", { studentId: student.uid }, "Chưa xóa được. Thử lại nhé.");
    onRemoved(student.uid);
    setRemoving(null);
  });

  return (
    <div className="space-y-5">
      {error && !adding && !removing && <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700">{error}</p>}
      {notice && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">{notice}</p>}

      {pending.length > 0 && (
        <section aria-labelledby="pending-heading" className="overflow-hidden rounded-2xl border border-amber-300 bg-white">
          <div className="flex min-h-14 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 py-1.5 pl-4 pr-2">
            <h2 id="pending-heading" className="text-sm font-bold text-gray-900">{pending.length} em xin vào lớp</h2>
            {pending.length > 1 && <button type="button" disabled={busy !== null} onClick={() => void review(pending, "approve", "all")} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-white disabled:opacity-50">{busy === "all" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}Duyệt tất cả</button>}
          </div>
          <ul className="divide-y divide-gray-100">
            {pending.map((student) => (
              <li key={student.studentId} className="flex items-center gap-2 py-2.5 pl-4 pr-2">
                <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold text-gray-900">{student.studentName}</p><p className="truncate text-sm text-gray-600">{student.studentEmail}</p></div>
                <button type="button" disabled={busy !== null} onClick={() => void review([student], "reject", student.studentId)} aria-label={`Từ chối ${student.studentName}`} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-50"><X size={16} aria-hidden="true" /><span className="max-sm:sr-only">Từ chối</span></button>
                <button type="button" disabled={busy !== null} onClick={() => void review([student], "approve", student.studentId)} aria-label={`Duyệt ${student.studentName}`} className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-success-700 px-3.5 text-sm font-semibold text-white hover:bg-success-800 disabled:opacity-50">{busy === student.studentId ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}Duyệt</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="students-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="students-heading" className="font-display text-xl font-extrabold text-gray-900">Học sinh {!loading && <span className="font-semibold tabular-nums text-gray-500">({students.length})</span>}</h2>
          <button type="button" onClick={() => { setError(null); selectClassTab("students", "them"); }} className="edu-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"><UserPlus size={17} aria-hidden="true" />Thêm học sinh</button>
        </div>
        {students.length > 6 && (
          <div className="relative mb-3">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Tìm học sinh trong lớp" placeholder="Tìm theo tên hoặc email" className={`${inputClass} h-11 !pl-10 text-base sm:max-w-sm sm:text-sm`} />
          </div>
        )}
        {loading ? <p role="status" className="py-10 text-center text-sm text-gray-600">Đang tải danh sách học sinh…</p>
          : students.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
              <p className="font-semibold text-gray-800">Lớp chưa có học sinh</p>
              <p className="mt-1 text-sm text-gray-600">Bấm “Sao chép link mời” ở đầu trang rồi gửi vào nhóm lớp là các em tự vào được.</p>
            </div>
          ) : shown.length === 0 ? <p className="rounded-2xl border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-600">Không có em nào khớp “{search.trim()}”.</p>
          : (
            <ul className="overflow-hidden rounded-2xl border border-gray-200 bg-white lg:grid lg:grid-cols-2">
              {shown.map((student) => (
                <li key={student.uid} className="flex items-center gap-1 border-b border-gray-100 pr-1.5 lg:odd:border-r">
                  <Link href={`/teacher/students/${encodeURIComponent(student.uid)}?fromClass=${encodeURIComponent(classId)}`} className="group flex min-h-15 min-w-0 flex-1 items-center gap-2 py-2 pl-4 hover:bg-gray-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-gray-900 group-hover:text-brand-700">{student.fullName}</span>
                      <span className="block truncate text-sm text-gray-600">{[student.email, student.school].filter(Boolean).join(" · ") || "Chưa có email"}</span>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-gray-400" />
                  </Link>
                  <button type="button" onClick={() => { setError(null); setRemoving(student); }} aria-label={`Xóa ${student.fullName} khỏi lớp`} title="Xóa khỏi lớp" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-500 hover:bg-danger-50 hover:text-danger-700"><UserMinus size={17} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
      </section>

      {adding && (
        <FormDialog title="Thêm học sinh" size="sm" submitLabel="Thêm vào lớp" busyLabel="Đang thêm…" busy={busy === "add"} disabled={!email.trim()} error={error} onClose={closeAdd} onSubmit={() => void add()}>
          <Field label="Email của học sinh" htmlFor="add-email" hint="Email em dùng để đăng nhập web. Thêm cả lớp thì gửi link mời nhanh hơn.">
            <input id="add-email" data-autofocus type="email" autoComplete="off" value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }} placeholder="hocsinh@gmail.com" className={`${inputClass} h-12 text-base`} />
          </Field>
        </FormDialog>
      )}
      {removing && (
        <FormDialog title={`Xóa ${removing.fullName} khỏi lớp?`} size="sm" danger submitLabel="Xóa khỏi lớp" busyLabel="Đang xóa…" busy={busy === "remove"} error={error} onClose={() => { setError(null); setRemoving(null); }} onSubmit={() => void remove(removing)}>
          <p className="text-sm leading-6 text-gray-700">Em sẽ không còn thấy khóa học, bài thi và bài tập của lớp. Tài khoản của em vẫn còn, thầy cô thêm lại lúc nào cũng được.</p>
        </FormDialog>
      )}
    </div>
  );
}
