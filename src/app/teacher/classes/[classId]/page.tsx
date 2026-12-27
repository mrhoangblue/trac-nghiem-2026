"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import AdminGuard from "@/components/AdminGuard";
import { useAuth } from "@/lib/AuthContext";
import { db } from "@/lib/firebase";
import { collection, doc, documentId, getDoc, getDocs, query, where } from "firebase/firestore";
import type { ClassDoc } from "@/utils/classroomTypes";
import { compareVietnameseNames } from "@/utils/examResultStats";
import { studentNumber, type ClassNumbering } from "@/utils/studentNumber";
import ClassLearningContent from "@/components/classroom/ClassLearningContent";
import ClassHero, { HeroChip } from "@/components/classroom/ClassHero";
import ClassScoreExport from "@/components/classroom/ClassScoreExport";
import ClassStudents, { fetchWithAuth, type PendingStudent, type StudentRow } from "@/components/classroom/ClassStudents";
import { ArrowLeft, Check, Link2, Loader2 } from "lucide-react";

const FIRESTORE_IN_LIMIT = 30;

function chunkIds<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

const byRoll = (a: StudentRow, b: StudentRow) => (a.roll ?? Infinity) - (b.roll ?? Infinity) || compareVietnameseNames(a.fullName, b.fullName);

interface ExamOption {
  id: string;
  title: string;
}

export default function TeacherClassDetailPage() {
  const { classId } = useParams<{ classId: string }>();
  const { user, isAdmin } = useAuth();

  const [classData, setClassData] = useState<(ClassDoc & { id: string }) | null>(null);
  const [profiles, setStudents] = useState<StudentRow[]>([]);
  const [numbering, setNumbering] = useState<ClassNumbering | null>(null);
  const students = useMemo(() => profiles.map((student) => {
    const roll = numbering?.rolls[student.uid];
    return roll && numbering ? { ...student, roll, number: studentNumber(numbering.code, roll) } : student;
  }).sort(byRoll), [profiles, numbering]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [pendingStudents, setPendingStudents] = useState<PendingStudent[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [myExams, setMyExams] = useState<ExamOption[]>([]);
  const [linkCopied, setLinkCopied] = useState(false);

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
          if (!cancelled) { setStudents(rows); setStudentsLoading(false); }
        };
        const loadPending = async () => {
          const response = await fetchWithAuth(user, `/api/classes/${encodeURIComponent(classId)}/members`);
          if (!response.ok) return;
          const payload = (await response.json()) as { members?: PendingStudent[]; numbering?: ClassNumbering | null };
          if (cancelled) return;
          setNumbering(payload.numbering ?? null);
          setPendingStudents((payload.members ?? []).filter((member) => member.status === "pending"));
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
          setNotice("Chưa tải được một phần danh sách của lớp. Tải lại trang để thử lại.");
        }
      } catch {
        if (!cancelled) setError("Không thể tải dữ liệu.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [classId, user, user?.uid, isAdmin]);

  const handleStudentAdded = (student: StudentRow) => {
    setStudents((current) => [...current.filter((item) => item.uid !== student.uid), student]);
    setClassData((current) => current ? { ...current, studentIds: [...new Set([...(current.studentIds ?? []), student.uid])] } : current);
  };
  const handleStudentRemoved = (uid: string) => {
    setStudents((current) => current.filter((item) => item.uid !== uid));
    setClassData((current) => current ? { ...current, studentIds: current.studentIds.filter((id) => id !== uid) } : current);
  };

  return (
    <AdminGuard>
      <div className="workspace-page mx-auto w-full max-w-5xl px-4 py-6 sm:py-8">
        {(loading || error || !classData) && (
          <Link href="/teacher/classes" className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
            <ArrowLeft size={15} aria-hidden="true" />Lớp học của tôi
          </Link>
        )}

        {loading ? (
          <p role="status" className="flex items-center justify-center gap-2 py-24 text-sm text-gray-600"><Loader2 size={18} className="animate-spin" aria-hidden="true" />Đang mở lớp…</p>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-danger-200 bg-danger-50 p-8 text-center font-semibold text-danger-700">{error}</div>
        ) : classData ? (
          <>
            <div className="mb-5">
              <ClassHero seed={classId} name={classData.name} subtitle={classData.description || undefined} back={{ href: "/teacher/classes", label: "Lớp học của tôi" }}>
                <HeroChip>Mã lớp <strong className="font-mono text-sm tracking-widest">{classData.classCode}</strong></HeroChip>
                <HeroChip>{classData.studentIds?.length ?? 0} học sinh</HeroChip>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(`${window.location.origin}/join/${classId}`).then(() => {
                      setLinkCopied(true);
                      window.setTimeout(() => setLinkCopied(false), 2000);
                    });
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
                >
                  {linkCopied ? <><Check size={15} aria-hidden="true" />Đã sao chép</> : <><Link2 size={15} aria-hidden="true" />Sao chép link mời</>}
                </button>
              </ClassHero>
            </div>

            <ClassLearningContent
              classId={classId} teacherMode managementBadge={pendingStudents.length}
              gradebookExtra={<ClassScoreExport className={classData.name} students={students} exams={myExams} />}
              management={<ClassStudents
                classId={classId} className={classData.name} numbering={numbering} onNumbering={setNumbering} students={students} loading={studentsLoading} pending={pendingStudents} notice={notice}
                onAdded={(student) => { handleStudentAdded(student); setPendingStudents((current) => current.filter((item) => item.studentId !== student.uid)); }}
                onRemoved={handleStudentRemoved}
                onReviewed={(student, approved) => {
                  setPendingStudents((current) => current.filter((item) => item.studentId !== student.studentId));
                  if (approved) handleStudentAdded({ uid: student.studentId, fullName: student.studentName, email: student.studentEmail });
                }}
              />}
            />
          </>
        ) : null}
      </div>
    </AdminGuard>
  );
}
