"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, Clock3, GraduationCap, Plus, UserRound } from "lucide-react";
import MathCover from "@/components/MathCover";
import JoinClassSection from "@/components/classroom/JoinClassSection";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";
import { useStudentMode } from "@/lib/StudentModeContext";

// Kéo theo thư viện Firestore nên chỉ tải sau khi danh sách lớp đã hiện.
const FindTeacherSection = dynamic(() => import("@/components/classroom/FindTeacherSection"), { ssr: false });

interface MembershipClass {
  id: string;
  name: string;
  description: string;
  teacherName: string;
  studentCount: number;
  isActive: boolean;
  status: "pending" | "active" | "suspended" | "rejected";
  requestedAt: string | null;
}

function Spinner() {
  return <div className="mx-auto my-14 h-10 w-10 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600" />;
}

export default function StudentClassesPage() {
  const { user, isMod, loading: authLoading } = useAuth();
  const { isStudentMode } = useStudentMode();
  const preview = isMod && isStudentMode;
  const cacheKey = `student-classes:${user?.uid}${preview ? ":preview" : ""}`;
  const [memberships, setMemberships] = useState<MembershipClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const fetchMemberships = useCallback(async (showLoading = true) => {
    if (!user) return;
    if (showLoading) setClassesLoading(true);
    setLoadError(false);
    try {
      const request = async (forceRefresh = false) => fetch(`/api/classes/memberships${preview ? "?preview=student" : ""}`, {
        headers: { Authorization: `Bearer ${await user.getIdToken(forceRefresh)}` },
        cache: "no-store",
      });
      let response = await request();
      if (response.status === 401) response = await request(true);
      if (!response.ok) throw new Error("Could not load memberships");
      const payload = (await response.json()) as { memberships?: MembershipClass[] };
      const rows = payload.memberships ?? [];
      setMemberships(rows);
      window.sessionStorage.setItem(cacheKey, JSON.stringify(rows));
    } catch (error) {
      console.error("Failed to fetch classes:", error);
      if (showLoading) setLoadError(true);
    } finally {
      setClassesLoading(false);
    }
  }, [user, preview, cacheKey]);

  useEffect(() => {
    const cached = user ? window.sessionStorage.getItem(cacheKey) : null;
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as MembershipClass[];
        queueMicrotask(() => {
          setMemberships(parsed);
          setClassesLoading(false);
        });
      } catch {
        window.sessionStorage.removeItem(cacheKey);
      }
    }
    queueMicrotask(() => void fetchMemberships(!cached));
  }, [fetchMemberships, user, cacheKey]);

  if (authLoading) return <Spinner />;
  if (!user) {
    return <SignInNotice>Đăng nhập để xem lớp học của em.</SignInNotice>;
  }

  const activeClasses = memberships.filter((item) => item.status === "active" && item.isActive);
  const pendingClasses = memberships.filter((item) => item.status === "pending");

  const joinPanels = (
    <div className="grid gap-5 xl:grid-cols-2">
      <JoinClassSection user={user} onRequested={() => fetchMemberships(false)} />
      <FindTeacherSection />
    </div>
  );

  return (
    <div className="workspace-page mx-auto w-full max-w-6xl space-y-7 px-4 py-6 sm:py-10">
      <header>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">Lớp học của em</h1>
        {!classesLoading && !loadError && activeClasses.length > 0 && <p className="mt-1 text-base text-gray-600">Đang học {activeClasses.length} lớp. Bài cần làm của mọi lớp nằm ở <Link href="/" className="font-semibold text-brand-700 underline underline-offset-4">Hôm nay</Link>.</p>}
      </header>

      {pendingClasses.length > 0 && (
        <section>
          <div className="mb-4 flex items-center gap-2"><Clock3 className="h-5 w-5 text-amber-600" /><h2 className="text-lg font-extrabold text-gray-900">Đang chờ giáo viên duyệt</h2></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pendingClasses.map((cls) => (
              <article key={cls.id} className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
                <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">Chờ duyệt</span>
                <h3 className="mt-3 font-extrabold text-gray-900">{cls.name}</h3>
                <p className="mt-2 flex items-center gap-2 text-sm text-gray-600"><UserRound className="h-4 w-4" />GV: {cls.teacherName}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="sr-only">Lớp đang tham gia</h2>
        {classesLoading ? <Spinner /> : loadError ? (
          <div className="rounded-2xl border border-danger-200 bg-danger-50 p-5 text-sm text-danger-700"><p>Chưa tải được danh sách lớp. Kiểm tra mạng rồi thử lại.</p><button type="button" onClick={() => void fetchMemberships()} className="mt-3 min-h-11 rounded-xl border border-danger-200 bg-white px-4 font-semibold">Thử lại</button></div>
        ) : activeClasses.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-gray-300 bg-white p-4">
            <GraduationCap className="h-8 w-8 shrink-0 text-brand-500" aria-hidden="true" />
            <p className="text-sm text-gray-700">{pendingClasses.length > 0 ? "Được duyệt là lớp hiện ở đây." : "Em chưa vào lớp nào. Nhập mã lớp giáo viên gửi ở ngay bên dưới."}</p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {activeClasses.map((cls) => (
              <li key={cls.id}>
                <Link href={`/student/classes/${cls.id}`} className="group relative flex min-h-32 flex-col justify-end overflow-hidden rounded-3xl p-5 text-white transition-shadow hover:shadow-[var(--shadow-lift)] sm:min-h-44">
                  <MathCover seed={cls.id} place="top" />
                  <span className="relative line-clamp-2 font-display text-xl font-extrabold leading-7 tracking-tight [text-shadow:0_1px_8px_rgb(0_0_0/.25)] sm:text-2xl sm:leading-8">{cls.name}</span>
                  <span className="relative mt-1 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate">{cls.teacherName} · {cls.studentCount} học sinh</span>
                    <ArrowRight size={20} aria-hidden="true" className="shrink-0 transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Đã có lớp thì phần vào lớp mới gập lại, đỡ chiếm chỗ. */}
      {activeClasses.length > 0 ? (
        <details className="group">
          <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-xl border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-800 hover:border-brand-300 hover:text-brand-700 [&::-webkit-details-marker]:hidden"><Plus size={17} aria-hidden="true" className="transition-transform group-open:rotate-45" />Vào lớp khác</summary>
          <div className="mt-4">{joinPanels}</div>
        </details>
      ) : !classesLoading && joinPanels}
    </div>
  );
}
