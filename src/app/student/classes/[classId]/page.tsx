"use client";

import { useParams } from "next/navigation";
import ClassLearningContent from "@/components/classroom/ClassLearningContent";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";

export default function StudentClassDetailPage() {
  const { classId } = useParams<{ classId: string }>();
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 py-24 text-sm font-semibold text-gray-500">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" />
        Đang kiểm tra tài khoản…
      </div>
    );
  }

  if (!user) {
    return <SignInNotice>Đăng nhập để xem khóa học và bài kiểm tra của lớp.</SignInNotice>;
  }

  return (
    <div className="workspace-page mx-auto w-full max-w-6xl px-4 pb-8 pt-4 sm:pt-6">
      <ClassLearningContent classId={classId} showClassHeader back={{ href: "/student/classes", label: "Lớp học của tôi" }} />
    </div>
  );
}
