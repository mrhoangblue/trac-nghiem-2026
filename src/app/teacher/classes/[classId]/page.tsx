"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import AdminGuard from "@/components/AdminGuard";
import { useAuth } from "@/lib/AuthContext";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import type { ClassDoc } from "@/utils/classroomTypes";
import ClassLearningContent from "@/components/classroom/ClassLearningContent";
import ClassHero, { HeroChip } from "@/components/classroom/ClassHero";
import { AlertTriangle, ArrowLeft, BarChart3, Check, Link2 } from "lucide-react";

// ─────────────────────────────────────────────────────────────────────────────
// Constants & helpers
// ─────────────────────────────────────────────────────────────────────────────

const FIRESTORE_IN_LIMIT = 30;

type TokenProvider = {
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
};

async function fetchWithAuth(user: TokenProvider, url: string, init: RequestInit = {}) {
  const send = async (forceRefresh: boolean) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${await user.getIdToken(forceRefresh)}`);
    return fetch(url, { ...init, headers });
  };
  let response = await send(false);
  if (response.status === 401) response = await send(true);
  return response;
}

function chunkIds<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface StudentRow {
  uid: string;
  fullName: string;
  email: string;
  school?: string;
}

interface PendingStudent {
  studentId: string;
  studentName: string;
  studentEmail: string;
  status: "pending";
  requestedAt: string | null;
}

interface ExamOption {
  id: string;
  title: string;
}

interface ScoreRow {
  stt: number;
  fullName: string;
  email: string;
  school: string;
  p1: number | string;
  p2: number | string;
  p3: number | string;
  total: number | string;
  submittedAt: string;
}

interface SubmissionData {
  p1: number;
  p2: number;
  p3: number;
  total: number;
  submittedAt: Date;
}

interface ExamSubmissionResponse {
  submissions?: Array<{
    id: string;
    studentEmail: string;
    submittedAtMillis: number | null;
    gradingStatus?: "pending" | "graded" | null;
    scores?: {
      p1?: number;
      p2?: number;
      p3?: number;
      total?: number;
    };
  }>;
  error?: string;
}

interface AddStudentForm {
  email: string;
  fullName: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared UI atoms
// ─────────────────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="flex justify-center py-24">
      <div className="relative w-10 h-10">
        <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
        <div className="absolute inset-0 rounded-full border-4 border-brand-600 border-t-transparent animate-spin" />
      </div>
    </div>
  );
}

function BtnSpinner() {
  return (
    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AddStudentModal
// ─────────────────────────────────────────────────────────────────────────────

interface AddStudentModalProps {
  classId: string;
  existingUids: Set<string>;
  onAdd: (student: StudentRow) => void;
  onClose: () => void;
}

function AddStudentModal({ classId, existingUids, onAdd, onClose }: AddStudentModalProps) {
  const { user } = useAuth();
  const [form, setForm] = useState<AddStudentForm>({ email: "", fullName: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  // Auto-focus the email input when modal opens
  useEffect(() => { emailRef.current?.focus(); }, []);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const email = form.email.trim().toLowerCase();
    if (!email) { setError("Vui lòng nhập Email học sinh."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Email không hợp lệ.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (!user) {
        setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        return;
      }

      const response = await fetchWithAuth(
        user,
        `/api/classes/${encodeURIComponent(classId)}/members`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        student?: StudentRow;
      } | null;

      if (!response.ok || !payload?.student) {
        const messages: Record<string, string> = {
          STUDENT_NOT_FOUND: "Không tìm thấy tài khoản với email này. Học sinh phải đăng ký trước.",
          STUDENT_ONLY: "Tài khoản này không phải tài khoản học sinh.",
          ALREADY_MEMBER: "Học sinh này đã có trong lớp.",
          FULL: "Lớp đã đủ số lượng học sinh tối đa.",
          FORBIDDEN: "Bạn không có quyền quản lý lớp này.",
          UNAUTHENTICATED: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        };
        setError(messages[payload?.error ?? ""] ?? "Không thể thêm học sinh. Vui lòng thử lại.");
        return;
      }

      if (existingUids.has(payload.student.uid)) {
        setError("Học sinh này đã có trong lớp.");
        return;
      }
      onAdd(payload.student);
    } catch (err) {
      console.error("[AddStudentModal]", err);
      setError("Đã xảy ra lỗi. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [form, classId, existingUids, onAdd, user]);

  return (
    // Backdrop
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      aria-modal="true"
      role="dialog"
      aria-labelledby="add-modal-title"
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
          <div>
            <h2 id="add-modal-title" className="text-lg font-extrabold text-gray-900">
              Thêm học sinh
            </h2>
            <p className="text-sm text-gray-400 mt-0.5">
              Học sinh phải có tài khoản trong hệ thống
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Email — primary lookup key */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5" htmlFor="add-email">
              Email <span className="text-danger-500">*</span>
            </label>
            <input
              ref={emailRef}
              id="add-email"
              type="email"
              value={form.email}
              onChange={(e) => { setForm((f) => ({ ...f, email: e.target.value })); setError(null); }}
              placeholder="hocsinh@gmail.com"
              className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 outline-none transition-all"
              disabled={loading}
              autoComplete="off"
            />
            <p className="text-xs text-gray-400 mt-1">
              Dùng để tìm tài khoản học sinh trong hệ thống
            </p>
          </div>

          {/* Full name — optional hint shown to teacher */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5" htmlFor="add-fullname">
              Họ và tên
              <span className="ml-1.5 text-xs font-normal text-gray-400">(tuỳ chọn — để xác nhận)</span>
            </label>
            <input
              id="add-fullname"
              type="text"
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              placeholder="Nguyễn Văn A"
              className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 outline-none transition-all"
              disabled={loading}
            />
          </div>

          {/* Error banner */}
          {error && (
            <div className="flex items-start gap-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-sm px-4 py-3 rounded-xl">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 py-2.5 border-2 border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={loading || !form.email.trim()}
              className="flex-1 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm transition-all flex items-center justify-center gap-2"
            >
              {loading ? <><BtnSpinner /> Đang thêm…</> : <><Check size={13} aria-hidden="true" />Thêm học sinh</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DeleteConfirmModal
// ─────────────────────────────────────────────────────────────────────────────

interface DeleteConfirmModalProps {
  student: StudentRow;
  classId: string;
  onDeleted: (uid: string) => void;
  onClose: () => void;
}

function DeleteConfirmModal({ student, classId, onDeleted, onClose }: DeleteConfirmModalProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !loading) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, loading]);

  const handleConfirm = async () => {
    setLoading(true);
    setError(null);
    try {
      if (!user) {
        setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        return;
      }
      const response = await fetchWithAuth(
        user,
        `/api/classes/${encodeURIComponent(classId)}/members`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studentId: student.uid }),
        },
      );
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(
          payload?.error === "FORBIDDEN"
            ? "Bạn không có quyền quản lý lớp này."
            : payload?.error === "UNAUTHENTICATED"
              ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
              : "Xóa thất bại. Vui lòng thử lại.",
        );
        return;
      }

      onDeleted(student.uid);
    } catch (err) {
      console.error("[DeleteConfirmModal]", err);
      setError("Xóa thất bại. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget && !loading) onClose(); }}
      aria-modal="true"
      role="alertdialog"
      aria-labelledby="del-modal-title"
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm animate-in fade-in zoom-in-95 duration-200">
        {/* Icon + heading */}
        <div className="px-6 pt-7 pb-4 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-danger-100 flex items-center justify-center text-2xl">
            🗑️
          </div>
          <h2 id="del-modal-title" className="text-lg font-extrabold text-gray-900">
            Xóa học sinh khỏi lớp?
          </h2>
          <p className="text-sm text-gray-500 mt-2 leading-relaxed">
            Bạn có chắc chắn muốn xóa{" "}
            <strong className="text-gray-800">{student.fullName}</strong>{" "}
            (<span className="font-mono text-xs">{student.email}</span>) khỏi lớp này?
            <br />
            <span className="text-xs text-gray-400 mt-1 inline-block">
              Tài khoản học sinh vẫn được giữ nguyên, chỉ xóa khỏi lớp.
            </span>
          </p>
        </div>

        {error && (
          <div className="mx-6 mb-3 text-sm text-danger-700 bg-danger-50 border border-danger-200 px-4 py-2.5 rounded-xl">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3 px-6 pb-6">
          <button
            onClick={onClose}
            disabled={loading}
            className="flex-1 py-2.5 border-2 border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            Giữ lại
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading}
            className="flex-1 py-2.5 bg-danger-600 hover:bg-danger-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm transition-all flex items-center justify-center gap-2"
          >
            {loading ? <><BtnSpinner /> Đang xóa…</> : "Xóa khỏi lớp"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

export default function TeacherClassDetailPage() {
  const { classId } = useParams<{ classId: string }>();
  const router = useRouter();
  const { user, isAdmin } = useAuth();

  const [classData, setClassData] = useState<(ClassDoc & { id: string }) | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [pendingStudents, setPendingStudents] = useState<PendingStudent[]>([]);
  const [reviewingStudentId, setReviewingStudentId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // ── Score export state ───────────────────────────────────────────────────
  const [myExams, setMyExams] = useState<ExamOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [scoreRows, setScoreRows] = useState<ScoreRow[] | null>(null);
  const [loadingScores, setLoadingScores] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"csv" | "xlsx" | "pdf" | null>(null);
  const [showScorePanel, setShowScorePanel] = useState(false);

  // ── Add / Delete student state ───────────────────────────────────────────
  const [showAddModal, setShowAddModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [deletingStudent, setDeletingStudent] = useState<StudentRow | null>(null);

  // ─────────────────────────────────────────────────────────────────────────
  // Initial data load
  // ─────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!classId || !user?.uid) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const cref = await getDoc(doc(db, "classes", classId));
        if (!cref.exists()) {
          if (!cancelled) setError("Không tìm thấy lớp học.");
          return;
        }
        const cd = cref.data() as ClassDoc;

        if (!isAdmin && cd.teacherId !== user.uid) {
          if (!cancelled) setError("Bạn không có quyền xem lớp này.");
          return;
        }

        if (!cancelled) setClassData({ ...cd, id: cref.id });

        // Hiện nội dung lớp ngay; danh sách học sinh, yêu cầu chờ duyệt và đề tải song song.
        if (!cancelled) setLoading(false);

        const loadStudents = async () => {
          const batches = chunkIds(cd.studentIds ?? [], FIRESTORE_IN_LIMIT);
          const snapshots = await Promise.all(batches.map((batch) => getDocs(query(collection(db, "users"), where(documentId(), "in", batch)))));
          const rows: StudentRow[] = snapshots.flatMap((snap) => snap.docs.map((d) => {
            const ud = d.data();
            return { uid: d.id, fullName: String(ud.fullName ?? "—"), email: String(ud.email ?? ""), school: ud.school ? String(ud.school) : "" };
          }));
          rows.sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));
          if (!cancelled) { setStudents(rows); setStudentsLoading(false); }
        };
        const loadPending = async () => {
          const response = await fetchWithAuth(user, `/api/classes/${encodeURIComponent(classId)}/members`);
          if (!response.ok) return;
          const payload = (await response.json()) as { members?: PendingStudent[] };
          if (!cancelled) setPendingStudents((payload.members ?? []).filter((member) => member.status === "pending"));
        };
        const loadExams = async () => {
          const response = await fetchWithAuth(user, "/api/exams/mine?scope=own");
          if (!response.ok) return;
          const payload = (await response.json()) as { exams: ExamOption[] };
          if (!cancelled) setMyExams(payload.exams.map(({ id, title }) => ({ id, title })));
        };
        const results = await Promise.allSettled([loadStudents(), loadPending(), loadExams()]);
        if (results.some((item) => item.status === "rejected") && !cancelled) {
          setStudentsLoading(false);
          setReviewError("Chưa tải được một phần danh sách của lớp. Tải lại trang để thử lại.");
        }
      } catch {
        if (!cancelled) setError("Không thể tải dữ liệu.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [classId, user, user?.uid, isAdmin]);

  // ─────────────────────────────────────────────────────────────────────────
  // Add student callback (called from modal on success)
  // ─────────────────────────────────────────────────────────────────────────

  const handleStudentAdded = useCallback((newStudent: StudentRow) => {
    setStudents((prev) => {
      const merged = [...prev, newStudent];
      merged.sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));
      return merged;
    });
    // Keep classData.studentIds in sync so the count badge updates
    setClassData((prev) =>
      prev
        ? { ...prev, studentIds: [...prev.studentIds, newStudent.uid] }
        : prev
    );
    // Reset score table since roster changed
    setScoreRows(null);
    setShowAddModal(false);
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // Delete student callback (called from modal on success)
  // ─────────────────────────────────────────────────────────────────────────

  const handleStudentDeleted = useCallback((uid: string) => {
    setStudents((prev) => prev.filter((s) => s.uid !== uid));
    setClassData((prev) =>
      prev
        ? { ...prev, studentIds: prev.studentIds.filter((id) => id !== uid) }
        : prev
    );
    setScoreRows(null);
    setDeletingStudent(null);
  }, []);

  const reviewJoinRequest = async (student: PendingStudent, action: "approve" | "reject") => {
    if (!user || reviewingStudentId) return;
    setReviewingStudentId(student.studentId);
    setReviewError(null);
    try {
      const response = await fetchWithAuth(user, `/api/classes/${encodeURIComponent(classId)}/members`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ studentId: student.studentId, action }),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setReviewError(payload?.error === "FULL" ? "Lớp đã đủ số lượng học sinh tối đa." : "Không thể cập nhật yêu cầu. Vui lòng thử lại.");
        return;
      }
      setPendingStudents((current) => current.filter((item) => item.studentId !== student.studentId));
      if (action === "approve") {
        handleStudentAdded({ uid: student.studentId, fullName: student.studentName, email: student.studentEmail });
      }
    } catch {
      setReviewError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setReviewingStudentId(null);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Score loading
  // ─────────────────────────────────────────────────────────────────────────

  const handleLoadScores = async () => {
    if (!selectedExamId || !classData || !user) return;
    setLoadingScores(true);
    setScoreRows(null);
    try {
      const studentEmails = new Set(students.map((student) => student.email.trim().toLowerCase()).filter(Boolean));
      const allSubmissions: Record<string, SubmissionData> = {};

      const response = await fetchWithAuth(
        user,
        `/api/exams/${encodeURIComponent(selectedExamId)}/submissions`,
        { cache: "no-store" },
      );
      const payload = await response.json().catch(() => null) as ExamSubmissionResponse | null;
      if (!response.ok) {
        throw new Error(payload?.error ?? "SUBMISSIONS_LOAD_FAILED");
      }
      for (const submission of payload?.submissions ?? []) {
        const email = String(submission.studentEmail ?? "").trim().toLowerCase();
        if (!studentEmails.has(email) || submission.gradingStatus === "pending") continue;
        const scores = submission.scores ?? {};
        const existing = allSubmissions[email];
        const submittedAt = submission.submittedAtMillis
          ? new Date(submission.submittedAtMillis)
          : new Date(0);
        if (!existing || (scores.total ?? 0) > existing.total) {
          allSubmissions[email] = {
            p1: scores.p1 ?? 0,
            p2: scores.p2 ?? 0,
            p3: scores.p3 ?? 0,
            total: scores.total ?? 0,
            submittedAt,
          };
        }
      }

      const rows: ScoreRow[] = students.map((s, idx) => {
        const sub = allSubmissions[s.email.trim().toLowerCase()];
        return {
          stt: idx + 1,
          fullName: s.fullName,
          email: s.email,
          school: s.school ?? "",
          p1: sub ? sub.p1 : "—",
          p2: sub ? sub.p2 : "—",
          p3: sub ? sub.p3 : "—",
          total: sub ? sub.total : "—",
          submittedAt: sub ? sub.submittedAt.toLocaleString("vi-VN") : "Chưa làm",
        };
      });

      setScoreRows(rows);
    } catch (err) {
      console.error("[handleLoadScores]", err);
      alert("Không thể tải điểm. Vui lòng thử lại.");
    } finally {
      setLoadingScores(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Export helpers
  // ─────────────────────────────────────────────────────────────────────────

  const getExamTitle = () =>
    myExams.find((e) => e.id === selectedExamId)?.title ?? selectedExamId;

  const csvCell = (v: string | number): string => {
    const s = String(v);
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  const exportCSV = () => {
    if (!scoreRows) return;
    setExportingFormat("csv");
    try {
      const HEADERS = ["STT", "Họ và tên", "Email", "Trường", "Phần I", "Phần II", "Phần III", "Tổng", "Nộp lúc"];
      const lines = [
        HEADERS.map(csvCell).join(","),
        ...scoreRows.map((r) =>
          [r.stt, r.fullName, r.email, r.school, r.p1, r.p2, r.p3, r.total, r.submittedAt]
            .map(csvCell).join(",")
        ),
      ];
      const csvContent = "﻿" + lines.join("\n"); // UTF-8 BOM for Excel
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bang-diem-${classData?.name ?? classId}-${getExamTitle()}.csv`.replace(/\s+/g, "_");
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingFormat(null);
    }
  };

  const exportXLSX = async () => {
    if (!scoreRows) return;
    setExportingFormat("xlsx");
    try {
      // Thư viện chỉ ghi file, không đọc file người dùng tải lên.
      const { default: writeExcelFile } = await import("write-excel-file/universal");
      const header = ["STT", "Họ và tên", "Email", "Trường", "Phần I", "Phần II", "Phần III", "Tổng", "Nộp lúc"]
        .map((value) => ({ value, fontWeight: "bold" as const }));
      const data = [
        header,
        ...scoreRows.map((r) => [r.stt, r.fullName, r.email, r.school, r.p1, r.p2, r.p3, r.total, r.submittedAt]
          .map((value) => (typeof value === "number" ? value : String(value ?? "")))),
      ];
      const blob = await writeExcelFile(data, {
        sheet: "Bảng điểm",
        columns: [5, 25, 28, 22, 8, 8, 8, 8, 20].map((width) => ({ width })),
      }).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bang-diem-${classData?.name ?? classId}-${getExamTitle()}.xlsx`.replace(/\s+/g, "_");
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingFormat(null);
    }
  };

  const printPDF = () => {
    if (!scoreRows) return;
    setExportingFormat("pdf");
    // Tên, trường, email do học sinh tự nhập; cửa sổ in cùng origin với trang này nên phải escape.
    const esc = (value: unknown) => String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const examTitle = esc(getExamTitle());
    const className = esc(classData?.name);
    const rows = scoreRows.map((r) => `<tr>
      <td>${esc(r.stt)}</td><td>${esc(r.fullName)}</td><td>${esc(r.email)}</td><td>${esc(r.school)}</td>
      <td>${esc(r.p1)}</td><td>${esc(r.p2)}</td><td>${esc(r.p3)}</td>
      <td><strong>${esc(r.total)}</strong></td><td>${esc(r.submittedAt)}</td>
    </tr>`).join("");

    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"/>
<title>Bảng điểm — ${className}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;margin:20px}
  h2{margin-bottom:4px} p.sub{color:#555;margin-bottom:16px;font-size:11px}
  table{border-collapse:collapse;width:100%}
  th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}
  th{background:#f0f4ff;font-weight:bold}
  tr:nth-child(even){background:#f9f9f9}
  @media print{body{margin:0}}
</style></head><body>
<h2>Bảng điểm lớp: ${className}</h2>
<p class="sub">Đề thi: ${examTitle} &nbsp;|&nbsp; Xuất lúc: ${new Date().toLocaleString("vi-VN")}</p>
<table><thead><tr>
  <th>STT</th><th>Họ và tên</th><th>Email</th><th>Trường</th>
  <th>Phần I</th><th>Phần II</th><th>Phần III</th><th>Tổng</th><th>Nộp lúc</th>
</tr></thead><tbody>${rows}</tbody></table>
</body></html>`;

    const win = window.open("", "_blank");
    if (!win) { setExportingFormat(null); return; }
    win.document.write(html);
    win.document.close();
    win.print();
    setExportingFormat(null);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Derived
  // ─────────────────────────────────────────────────────────────────────────

  const existingUids = new Set(students.map((s) => s.uid));

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <AdminGuard>
      <div className="workspace-page max-w-5xl mx-auto px-4 py-8 sm:py-10 w-full">
        {(loading || error || !classData) && (
          <Link href="/teacher/classes" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
            <ArrowLeft size={15} aria-hidden="true" />Quản lý lớp học
          </Link>
        )}

        {loading ? (
          <Spinner />
        ) : error ? (
          <div className="bg-danger-50 border border-danger-200 rounded-2xl p-8 text-center text-danger-700 font-semibold">
            {error}
          </div>
        ) : classData ? (
          <>
            {/* ── Class header ──────────────────────────────────────────── */}
            <div className="mb-5">
              <ClassHero name={classData.name} subtitle={classData.description || undefined} back={{ href: "/teacher/classes", label: "Quản lý lớp học" }}>
                <HeroChip>Mã lớp <strong className="font-mono text-sm tracking-[0.3em]">{classData.classCode}</strong></HeroChip>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(`${window.location.origin}/join/${classId}`).then(() => {
                      setLinkCopied(true);
                      window.setTimeout(() => setLinkCopied(false), 2000);
                    });
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white px-3 py-1 font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
                >
                  {linkCopied ? <><Check size={13} aria-hidden="true" />Đã sao chép</> : <><Link2 size={13} aria-hidden="true" />Sao chép link mời</>}
                </button>
                <HeroChip>{classData.studentIds?.length ?? 0} học sinh</HeroChip>
                {pendingStudents.length > 0 && <HeroChip tone="warn">{pendingStudents.length} chờ duyệt</HeroChip>}
              </ClassHero>
            </div>

            <ClassLearningContent classId={classId} teacherMode managementBadge={pendingStudents.length} management={<>
            {pendingStudents.length > 0 && (
              <section className="mb-8 overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-sm">
                <div className="border-b border-amber-100 bg-amber-50/70 px-6 py-4">
                  <h2 className="font-extrabold text-gray-900">Yêu cầu tham gia</h2>
                  <p className="mt-0.5 text-sm text-gray-500">Chỉ học sinh được duyệt mới có thể truy cập lớp và học liệu.</p>
                </div>
                {reviewError && <p className="mx-6 mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700">{reviewError}</p>}
                <div className="divide-y divide-gray-100">
                  {pendingStudents.map((student) => (
                    <div key={student.studentId} className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900">{student.studentName}</p>
                        <p className="truncate text-sm text-gray-500">{student.studentEmail}</p>
                      </div>
                      <div className="flex gap-2">
                        <button disabled={reviewingStudentId !== null} onClick={() => reviewJoinRequest(student, "reject")} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-600 transition hover:border-danger-200 hover:bg-danger-50 hover:text-danger-700 disabled:opacity-50">Từ chối</button>
                        <button disabled={reviewingStudentId !== null} onClick={() => reviewJoinRequest(student, "approve")} className="rounded-xl bg-success-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-success-700 disabled:opacity-50">
                          {reviewingStudentId === student.studentId ? "Đang duyệt…" : <><Check size={13} aria-hidden="true" />Duyệt vào lớp</>}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ── Students table ────────────────────────────────────────── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden mb-8">
              {/* Panel header with Add button */}
              <div className="px-6 py-4 border-b border-gray-50 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-extrabold text-gray-900">Danh sách học sinh</h2>
                  <p className="text-gray-500 text-sm mt-0.5">
                    Nhấn vào tên để xem chi tiết bài thi.
                  </p>
                </div>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 active:scale-95 text-white text-sm font-bold rounded-xl shadow-sm transition-all whitespace-nowrap"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                  </svg>
                  Thêm học sinh
                </button>
              </div>

              {studentsLoading ? (
                <p role="status" className="px-6 py-10 text-center text-sm text-gray-500">Đang tải danh sách học sinh…</p>
              ) : students.length === 0 ? (
                <div className="text-center py-16 text-gray-400 text-sm font-medium">
                  Chưa có học sinh nào tham gia lớp.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider">
                        <th className="text-left px-6 py-3 font-semibold">Họ và tên</th>
                        <th className="text-left px-4 py-3 font-semibold">Email</th>
                        <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">Trường</th>
                        {/* Action column — narrow, no label */}
                        <th className="w-12 px-3 py-3" aria-label="Hành động" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {students.map((s, i) => (
                        <tr
                          key={s.uid}
                          className={`group transition-colors ${i % 2 === 1 ? "bg-gray-50/40" : ""} hover:bg-brand-50/60`}
                        >
                          {/* Name — clickable to student detail */}
                          <td
                            className="px-6 py-4 font-semibold text-gray-900 whitespace-nowrap cursor-pointer"
                            onClick={() =>
                              router.push(
                                `/teacher/students/${encodeURIComponent(s.uid)}?fromClass=${encodeURIComponent(classId ?? "")}`
                              )
                            }
                          >
                            {s.fullName}
                          </td>
                          <td
                            className="px-4 py-4 text-gray-500 text-xs cursor-pointer"
                            onClick={() =>
                              router.push(
                                `/teacher/students/${encodeURIComponent(s.uid)}?fromClass=${encodeURIComponent(classId ?? "")}`
                              )
                            }
                          >
                            {s.email || "—"}
                          </td>
                          <td
                            className="px-4 py-4 text-gray-600 text-xs hidden sm:table-cell cursor-pointer"
                            onClick={() =>
                              router.push(
                                `/teacher/students/${encodeURIComponent(s.uid)}?fromClass=${encodeURIComponent(classId ?? "")}`
                              )
                            }
                          >
                            {s.school || "—"}
                          </td>

                          {/* Delete button */}
                          <td className="px-3 py-4 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeletingStudent(s);
                              }}
                              title={`Xóa ${s.fullName} khỏi lớp`}
                              aria-label={`Xóa ${s.fullName} khỏi lớp`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-8 h-8 flex items-center justify-center rounded-lg text-danger-400 hover:text-danger-600 hover:bg-danger-50 transition-all"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* ── Score export panel ────────────────────────────────────── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
              <button
                onClick={() => setShowScorePanel((v) => !v)}
                className="w-full flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <BarChart3 size={20} className="text-brand-600" aria-hidden="true" />
                  <div className="text-left">
                    <h2 className="font-extrabold text-gray-900">Xuất bảng điểm</h2>
                    <p className="text-gray-500 text-sm">CSV, XLSX hoặc in PDF</p>
                  </div>
                </div>
                <svg
                  className={`w-5 h-5 text-gray-400 transition-transform duration-200 ${showScorePanel ? "rotate-180" : ""}`}
                  fill="none" stroke="currentColor" viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {showScorePanel && (
                <div className="border-t border-gray-100 px-6 pb-6 pt-5 space-y-5">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-2">Chọn đề thi</label>
                    {myExams.length === 0 ? (
                      <p className="text-sm text-gray-400">Bạn chưa có đề thi nào.</p>
                    ) : (
                      <div className="flex gap-3">
                        <select
                          value={selectedExamId}
                          onChange={(e) => { setSelectedExamId(e.target.value); setScoreRows(null); }}
                          className="flex-1 p-2.5 border-2 border-gray-200 rounded-xl text-sm focus:border-brand-500 outline-none transition-colors"
                        >
                          <option value="">— Chọn đề thi —</option>
                          {myExams.map((e) => (
                            <option key={e.id} value={e.id}>{e.title}</option>
                          ))}
                        </select>
                        <button
                          onClick={handleLoadScores}
                          disabled={!selectedExamId || loadingScores || students.length === 0}
                          className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm transition-all whitespace-nowrap flex items-center gap-2"
                        >
                          {loadingScores ? <><BtnSpinner /> Đang tải…</> : "Tải điểm"}
                        </button>
                      </div>
                    )}
                    {students.length === 0 && (
                      <p className="text-xs text-amber-600 mt-2">Lớp chưa có học sinh.</p>
                    )}
                  </div>

                  {scoreRows && (
                    <>
                      <div className="flex flex-wrap gap-2 justify-end">
                        {(
                          [
                            { fmt: "csv"  as const, label: "CSV",      color: "bg-success-600 hover:bg-success-700", icon: "⬇" },
                            { fmt: "xlsx" as const, label: "XLSX",     color: "bg-brand-600 hover:bg-brand-700",       icon: "⬇" },
                            { fmt: "pdf"  as const, label: "In / PDF", color: "bg-danger-600 hover:bg-danger-700",       icon: "🖨" },
                          ]
                        ).map(({ fmt, label, color, icon }) => (
                          <button
                            key={fmt}
                            onClick={fmt === "csv" ? exportCSV : fmt === "xlsx" ? exportXLSX : printPDF}
                            disabled={exportingFormat !== null}
                            className={`flex items-center gap-2 px-4 py-2 ${color} disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm transition-all`}
                          >
                            {exportingFormat === fmt
                              ? <BtnSpinner />
                              : <span>{icon ?? "⬇"}</span>
                            }
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="overflow-x-auto rounded-2xl border border-gray-100">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-brand-50 text-brand-700 text-xs uppercase tracking-wider">
                              <th className="text-center px-3 py-3 font-bold w-10">STT</th>
                              <th className="text-left px-4 py-3 font-bold">Họ và tên</th>
                              <th className="text-left px-4 py-3 font-bold hidden sm:table-cell">Email</th>
                              <th className="text-center px-3 py-3 font-bold">Phần I</th>
                              <th className="text-center px-3 py-3 font-bold">Phần II</th>
                              <th className="text-center px-3 py-3 font-bold">Phần III</th>
                              <th className="text-center px-3 py-3 font-bold">Tổng</th>
                              <th className="text-left px-4 py-3 font-bold hidden md:table-cell">Nộp lúc</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {scoreRows.map((r, i) => (
                              <tr key={r.email + i} className={i % 2 === 1 ? "bg-gray-50/50" : ""}>
                                <td className="text-center px-3 py-3 text-gray-400 text-xs">{r.stt}</td>
                                <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">{r.fullName}</td>
                                <td className="px-4 py-3 text-gray-400 text-xs hidden sm:table-cell">{r.email}</td>
                                <td className="text-center px-3 py-3 text-gray-700">{r.p1}</td>
                                <td className="text-center px-3 py-3 text-gray-700">{r.p2}</td>
                                <td className="text-center px-3 py-3 text-gray-700">{r.p3}</td>
                                <td className="text-center px-3 py-3 font-black text-brand-700">{r.total}</td>
                                <td className="px-4 py-3 text-gray-400 text-xs hidden md:table-cell whitespace-nowrap">
                                  {r.submittedAt}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <p className="text-xs text-gray-400 text-right">
                        Tổng {scoreRows.length} học sinh · Đã làm:{" "}
                        {scoreRows.filter((r) => r.total !== "—").length}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
            </>} />
          </>
        ) : null}
      </div>

      {/* ── Modals (rendered outside main card, above everything) ─── */}
      {showAddModal && classId && (
        <AddStudentModal
          classId={classId}
          existingUids={existingUids}
          onAdd={handleStudentAdded}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {deletingStudent && classId && (
        <DeleteConfirmModal
          student={deletingStudent}
          classId={classId}
          onDeleted={handleStudentDeleted}
          onClose={() => setDeletingStudent(null)}
        />
      )}
    </AdminGuard>
  );
}
