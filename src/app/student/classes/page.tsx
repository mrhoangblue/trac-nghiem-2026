"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, GraduationCap, Plus, UserRound } from "lucide-react";
import MathCover from "@/components/MathCover";
import JoinClassSection from "@/components/classroom/JoinClassSection";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";
import { useStudentMode } from "@/lib/StudentModeContext";
import { readView, writeView } from "@/lib/viewCache";
import { duration, useMinuteNow } from "@/components/classroom/ClassExamCard";
import type { TodayView } from "@/utils/studentToday";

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

  // Việc cần làm của từng lớp, dùng chung dữ liệu với trang Hôm nay. Không tải được thì thẻ lớp chỉ thiếu dòng này.
  const [today, setToday] = useState<TodayView | null>(null);
  const now = useMinuteNow();
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const key = preview ? "today:preview" : "today";
    void (async () => {
      const cached = readView<TodayView>(user.uid, key);
      await Promise.resolve();
      if (cached && alive) setToday(cached);
      try {
        const response = await fetch(`/api/student/today${preview ? "?preview=student" : ""}`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
        if (!response.ok) return;
        const next = await response.json() as TodayView;
        writeView(user.uid, key, next);
        if (alive) setToday(next);
      } catch { /* giữ bản cũ */ }
    })();
    return () => { alive = false; };
  }, [user, preview]);
  const workOf = (classId: string) => {
    const todos = today?.todos.filter((item) => item.classId === classId) ?? [];
    const nearest = Math.min(...todos.flatMap((item) => item.deadlineMillis ?? []));
    return { count: todos.length, left: now && Number.isFinite(nearest) && nearest > now ? nearest - now : null };
  };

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
        {!classesLoading && !loadError && activeClasses.length > 0 && <p className="mt-1 text-base text-gray-600">Em đang học {activeClasses.length} lớp.</p>}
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
            {activeClasses.map((cls) => {
              const work = workOf(cls.id);
              return (
                <li key={cls.id}>
                  <Link href={`/student/classes/${cls.id}`} className="group block h-full overflow-hidden rounded-3xl border border-gray-200 bg-white transition-shadow hover:shadow-[var(--shadow-lift)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
                    <span className="relative flex min-h-28 flex-col justify-end overflow-hidden p-5 text-white sm:min-h-36">
                      <MathCover seed={cls.id} place="top" />
                      <span className="relative line-clamp-2 font-display text-xl font-extrabold leading-7 tracking-tight [text-shadow:0_1px_8px_rgb(0_0_0/.25)] sm:text-2xl sm:leading-8">{cls.name}</span>
                      <span className="relative mt-0.5 truncate text-sm">{cls.teacherName} · {cls.studentCount} học sinh</span>
                    </span>
                    <span className="flex min-h-14 items-center justify-between gap-3 px-5 py-3 text-[15px]">
                      {!today ? <span className="font-semibold text-gray-900">Vào lớp</span>
                        : work.count === 0 ? <span className="inline-flex items-center gap-2 font-semibold text-emerald-800"><CheckCircle2 size={18} aria-hidden="true" />Đã làm hết bài</span>
                        : <span className="font-bold text-gray-900">{work.count} bài cần làm{work.left !== null && <span className={`font-medium ${work.left < 86_400_000 ? "text-danger-700" : "text-gray-600"}`}> · còn {duration(work.left)}</span>}</span>}
                      <ArrowRight size={19} aria-hidden="true" className="shrink-0 text-brand-700 transition-transform group-hover:translate-x-1" />
                    </span>
                  </Link>
                </li>
              );
            })}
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
