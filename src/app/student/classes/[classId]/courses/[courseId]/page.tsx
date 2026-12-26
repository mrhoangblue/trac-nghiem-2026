"use client";

import { useParams } from "next/navigation";
import ClassLearningContent from "@/components/classroom/ClassLearningContent";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";

export default function StudentCoursePage() {
  const { classId, courseId } = useParams<{ classId: string; courseId: string }>();
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="py-24 text-center text-sm font-semibold text-gray-500">Đang mở khóa học…</div>;
  }
  if (!user) {
    return <SignInNotice>Đăng nhập để học tiếp.</SignInNotice>;
  }

  return (
    <div className="workspace-page mx-auto w-full max-w-[1700px] px-3 py-4 sm:px-5 sm:py-6">
      <ClassLearningContent classId={classId} courseId={courseId} />
    </div>
  );
}
