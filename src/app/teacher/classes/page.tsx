"use client";

import AdminGuard from "@/components/AdminGuard";
import { useAuth } from "@/lib/AuthContext";
import TeacherClassPanel from "@/components/classroom/TeacherClassPanel";

export default function TeacherClassesPage() {
  const { user, userProfile } = useAuth();

  return (
    <AdminGuard>
      <div className="workspace-page mx-auto w-full max-w-5xl px-4 py-6 sm:py-8">
        {user && userProfile && (
          <TeacherClassPanel />
        )}
      </div>
    </AdminGuard>
  );
}
