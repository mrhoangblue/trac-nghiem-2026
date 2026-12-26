"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Link2, PenLine, Plus, Trash2, UserPlus } from "lucide-react";
import ActionMenu from "@/components/ActionMenu";
import FormDialog from "@/components/FormDialog";
import CreateClassModal from "./CreateClassModal";
import { deleteClass } from "@/lib/classroomService";
import { useAuth } from "@/lib/AuthContext";

interface ClassRow {
  id: string;
  name: string;
  classCode: string;
  description: string;
  teacherId: string;
  teacherName: string;
  studentCount: number;
  maxStudents?: number;
  isActive: boolean;
  pendingMembers?: number;
  ungradedAssignments?: number;
}

export default function TeacherClassPanel() {
  const { user, userProfile } = useAuth();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ClassRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadClasses = useCallback(async (showLoading = true) => {
    if (!user) return;
    if (showLoading) setLoading(true);
    setLoadError(null);
    try {
      const request = async (forceRefresh = false) => fetch("/api/classes", {
        headers: { Authorization: `Bearer ${await user.getIdToken(forceRefresh)}` },
        cache: "no-store",
      });
      let response = await request();
      if (response.status === 401) response = await request(true);
      const payload = (await response.json().catch(() => null)) as {
        classes?: ClassRow[];
        error?: string;
      } | null;
      if (!response.ok || !payload?.classes) {
        throw new Error(payload?.error ?? "LOAD_FAILED");
      }
      setClasses(payload.classes);
      window.sessionStorage.setItem(`teacher-classes:${user.uid}`, JSON.stringify(payload.classes));
    } catch (error) {
      console.error("Failed to load classes:", error);
      if (showLoading) setLoadError("Không thể tải danh sách lớp từ máy chủ. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const cached = user ? window.sessionStorage.getItem(`teacher-classes:${user.uid}`) : null;
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as ClassRow[];
        queueMicrotask(() => {
          setClasses(parsed);
          setLoading(false);
        });
      } catch {
        window.sessionStorage.removeItem(`teacher-classes:${user?.uid}`);
      }
    }
    const timeoutId = window.setTimeout(() => { void loadClasses(!cached); }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadClasses, user]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !user || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      let result = await deleteClass(pendingDelete.id, await user.getIdToken());
      if (!result.success && result.error === "UNAUTHENTICATED") {
        result = await deleteClass(pendingDelete.id, await user.getIdToken(true));
      }
      if (!result.success) {
        setDeleteError(result.error === "FORBIDDEN" ? "Bạn không có quyền xóa lớp này." : "Không thể xóa lớp. Vui lòng thử lại.");
        return;
      }
      setClasses((current) => current.filter((item) => item.id !== pendingDelete.id));
      const nextClasses = classes.filter((item) => item.id !== pendingDelete.id);
      window.sessionStorage.setItem(`teacher-classes:${user.uid}`, JSON.stringify(nextClasses));
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section aria-labelledby="classes-heading">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 id="classes-heading" className="font-display text-2xl font-extrabold text-gray-900 sm:text-3xl">Lớp học của tôi</h1>
        <button type="button" onClick={() => setShowModal(true)} className="edu-btn inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"><Plus size={17} aria-hidden="true" />Tạo lớp</button>
      </div>

      {loading ? (
        <div role="status" aria-label="Đang tải danh sách lớp" className="space-y-3">{[0, 1, 2].map((item) => <div key={item} className="h-20 animate-pulse rounded-2xl bg-white" />)}</div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-danger-200 bg-danger-50 px-6 py-8 text-center">
          <p className="font-semibold text-danger-700">{loadError}</p>
          <button type="button" onClick={() => void loadClasses()} className="mt-4 min-h-11 rounded-xl border border-danger-200 bg-white px-4 text-sm font-semibold text-danger-700">Tải lại</button>
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <h2 className="font-display text-lg font-bold text-gray-900">Tạo lớp học đầu tiên</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-gray-600">Có lớp rồi thầy cô gửi link mời cho học sinh, giao bài tập, giao đề và theo dõi điểm ở cùng một chỗ.</p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {classes.map((cls) => {
            const grading = cls.ungradedAssignments ?? 0;
            const joining = cls.pendingMembers ?? 0;
            return (
              <li key={cls.id} className="flex items-center pr-1.5">
                <Link href={`/teacher/classes/${cls.id}`} className="group flex min-h-20 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 py-3.5 pl-4 pr-2 hover:bg-gray-50 sm:pl-5">
                  <span className="min-w-0 flex-1 basis-52">
                    <span className="line-clamp-2 font-display text-lg font-bold leading-6 text-gray-900 group-hover:text-brand-700">{cls.name}</span>
                    <span className="mt-0.5 block truncate text-sm text-gray-600">{cls.studentCount}{cls.maxStudents ? `/${cls.maxStudents}` : ""} học sinh{!cls.isActive && " · Đã đóng"}{cls.description && ` · ${cls.description}`}</span>
                  </span>
                  {(grading > 0 || joining > 0) && (
                    <span className="flex flex-wrap gap-2 text-sm font-semibold">
                      {grading > 0 && <span className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-1 text-violet-800"><PenLine size={14} aria-hidden="true" />{grading} bài tập chờ chấm</span>}
                      {joining > 0 && <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1 text-amber-900"><UserPlus size={14} aria-hidden="true" />{joining} chờ duyệt</span>}
                    </span>
                  )}
                </Link>
                <ActionMenu label={`Thao tác với lớp ${cls.name}`} items={[
                  { label: copied === cls.id ? "Đã sao chép" : "Sao chép link mời", icon: Link2, onSelect: () => void navigator.clipboard.writeText(`${window.location.origin}/join/${cls.id}`).then(() => setCopied(cls.id)).catch(() => undefined) },
                  { label: "Xóa lớp", icon: Trash2, danger: true, onSelect: () => { setDeleteError(null); setPendingDelete(cls); } },
                ]} />
              </li>
            );
          })}
        </ul>
      )}

      {pendingDelete && (
        <FormDialog title={`Xóa lớp “${pendingDelete.name}”?`} size="sm" danger submitLabel="Xóa lớp" busyLabel="Đang xóa…" busy={deleting} error={deleteError} onClose={() => setPendingDelete(null)} onSubmit={() => void handleConfirmDelete()}>
          <p className="text-sm leading-6 text-gray-700">Khóa học, danh sách {pendingDelete.studentCount} học sinh và tiến độ học của lớp sẽ mất hẳn, không lấy lại được.</p>
        </FormDialog>
      )}

      {showModal && <CreateClassModal onClose={() => setShowModal(false)} onCreated={(result) => {
        setClasses((current) => {
          const nextClasses = [...current, { id: result.classId, name: result.name, classCode: result.classCode, description: "", teacherId: user?.uid ?? "", teacherName: userProfile?.fullName ?? "Giáo viên", studentCount: 0, isActive: true }].sort((a, b) => a.name.localeCompare(b.name, "vi"));
          if (user) window.sessionStorage.setItem(`teacher-classes:${user.uid}`, JSON.stringify(nextClasses));
          return nextClasses;
        });
      }} />}
    </section>
  );
}
