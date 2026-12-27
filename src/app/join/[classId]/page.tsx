"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { getClassById, joinClassById, type PublicClassInfo } from "@/lib/classroomService";
import StateIcon from "@/components/StateIcon";
import { Check, XCircle } from "lucide-react";

function Spinner() {
  return (
    <div className="flex justify-center py-20">
      <div className="relative w-10 h-10">
        <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
        <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin" />
      </div>
    </div>
  );
}

export default function JoinClassByLinkPage() {
  const { classId } = useParams<{ classId: string }>();
  const router = useRouter();
  const { user, loading: authLoading, login } = useAuth();

  const [classData, setClassData] = useState<PublicClassInfo | null>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [joining, setJoining] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!classId || authLoading) return;
    if (!user) { queueMicrotask(() => setPageLoading(false)); return; }
    let cancelled = false;
    user.getIdToken()
      .then((token) => getClassById(classId, token))
      .then((data) => {
        if (cancelled) return;
        if (!data || !data.isActive) setNotFound(true);
        else setClassData(data);
      })
      .catch(() => { if (!cancelled) setNotFound(true); })
      .finally(() => { if (!cancelled) setPageLoading(false); });
    return () => { cancelled = true; };
  }, [authLoading, classId, user]);

  const handleJoin = async () => {
    if (!user || joining) return;
    setJoining(true);
    setResult(null);
    try {
      let res = await joinClassById(classId, await user.getIdToken());
      if (!res.success && res.error === "UNAUTHENTICATED") {
        res = await joinClassById(classId, await user.getIdToken(true));
      }
      if (res.success) {
        setResult({ success: true, message: `Đã gửi yêu cầu vào lớp “${res.className}”. Giáo viên sẽ duyệt yêu cầu của em.` });
        setTimeout(() => router.push("/student/classes"), 1800);
      } else {
        const msgs: Record<string, string> = {
          NOT_FOUND: "Liên kết lớp không còn hợp lệ.",
          INACTIVE: "Lớp này đã đóng. Liên hệ giáo viên để biết thêm.",
          FULL: "Lớp đã đầy. Liên hệ giáo viên để được xét duyệt.",
          ALREADY_JOINED: "Em đã là thành viên của lớp này rồi.",
          ALREADY_PENDING: "Yêu cầu của em đang chờ giáo viên duyệt.",
          SUSPENDED: "Tài khoản của em đang bị tạm dừng trong lớp này.",
        };
        setResult({ success: false, message: msgs[res.error ?? ""] ?? "Có lỗi xảy ra. Vui lòng thử lại." });
      }
    } catch {
      setResult({ success: false, message: "Có lỗi xảy ra. Vui lòng thử lại sau." });
    } finally {
      setJoining(false);
    }
  };

  // Vừa đăng nhập ngay tại trang này: chờ tải xong thông tin lớp rồi mới hiện.
  if (authLoading || pageLoading || (user && !classData && !notFound)) return <Spinner />;

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-10 max-w-sm w-full text-center">
          <StateIcon icon="lock" className="mb-4" />
          <h1 className="text-xl font-extrabold text-gray-900 mb-2">Cần đăng nhập</h1>
          <p className="text-gray-600 text-sm mb-6">Đăng nhập xong em sẽ quay lại đúng lớp này để gửi yêu cầu tham gia.</p>
          <button
            type="button"
            onClick={login}
            className="min-h-12 px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-all"
          >
            Đăng nhập bằng Google
          </button>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-10 max-w-sm w-full text-center">
          <StateIcon icon="school" tone="muted" className="mb-4" />
          <h1 className="text-xl font-extrabold text-gray-900 mb-2">Không tìm thấy lớp học</h1>
          <p className="text-gray-600 text-sm mb-6">
            Lớp học này không tồn tại hoặc đã đóng. Liên hệ giáo viên để được hỗ trợ.
          </p>
          <Link
            href="/student/classes"
            className="inline-block px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-all"
          >
            ← Quay lại
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="workspace-surface bg-white rounded-2xl p-8 max-w-md w-full">
        {/* Header */}
        <div className="text-center mb-8">
          <StateIcon icon="school" className="mb-4" />
          <p className="text-xs text-gray-600 font-semibold uppercase tracking-widest mb-1">
            Lớp học của {classData?.teacherName}
          </p>
          <h1 className="text-2xl font-extrabold text-gray-900">{classData?.name}</h1>
          <p className="text-sm text-gray-600 mt-1">
            {classData?.studentCount ?? 0} học sinh đã tham gia
          </p>
        </div>

        {classData?.isMember ? (
          <div className="text-center">
            <p className="text-base font-semibold text-gray-800">Em đã ở trong lớp này rồi.</p>
            <Link href={`/student/classes/${classId}`} className="edu-btn mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-sm font-semibold text-white">Vào lớp</Link>
          </div>
        ) : result?.success ? (
          <div className="flex flex-col items-center gap-4 py-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-lg shadow-emerald-500/30"><Check size={28} aria-hidden="true" /></div>
            <p className="text-success-700 font-bold text-center">{result.message}</p>
            <p className="text-gray-600 text-sm">Đang chuyển hướng…</p>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-center">
              <p className="text-sm leading-6 text-gray-600">
                Đây là liên kết mời trực tiếp. Sau khi gửi, yêu cầu sẽ xuất hiện trong danh sách chờ của giáo viên.
              </p>
              <button
                onClick={handleJoin}
                disabled={joining}
                className="edu-btn mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {joining && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
                {joining ? "Đang gửi…" : "Gửi yêu cầu tham gia"}
              </button>
            </div>

            {result && !result.success && (
              <div className="mt-6 flex items-start gap-3 p-4 rounded-xl text-sm font-medium border bg-danger-50 border-danger-200 text-danger-700">
                <XCircle size={18} className="shrink-0" aria-hidden="true" />
                <span>{result.message}</span>
              </div>
            )}

            <div className="mt-8 pt-6 border-t border-gray-100 text-center">
              <Link href="/student/classes" className="inline-flex min-h-11 items-center text-sm font-semibold text-gray-600 hover:text-gray-900">
                ← Quay lại danh sách lớp
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
