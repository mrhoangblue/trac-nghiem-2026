"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { courseStepHref, readCourseReturn } from "@/utils/courseReturn";

const noSubscribe = () => () => {};

/** Nộp xong bài kiểm tra mở từ khóa học: nút về đúng bước đang học. Mở đề từ nơi khác thì không hiện. */
export default function CourseReturnBar() {
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const step = readCourseReturn(search);
  if (!step) return null;
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-5">
      <Link href={courseStepHref(step)} className="edu-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold text-white sm:w-auto">
        <ArrowLeft size={18} aria-hidden="true" />Về bài học để học tiếp
      </Link>
    </div>
  );
}
