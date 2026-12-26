import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";

export interface StudentCourse { id: string; title: string; href: string; coverImageUrl: string; lessons: number; total: number; done: number }

/** Khóa học của lớp: mỗi chương một hàng, thấy ngay đang học dở chương nào. */
export default function StudentCourseList({ courses }: { courses: StudentCourse[] }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {courses.map((course) => {
        const soon = course.total === 0;
        const finished = !soon && course.done >= course.total;
        const body = (
          <>
            {course.coverImageUrl
              ? <span aria-hidden="true" className="h-16 w-16 shrink-0 rounded-xl bg-gray-200 bg-cover bg-center sm:w-24" style={{ backgroundImage: `url(${JSON.stringify(course.coverImageUrl)})` }} />
              : <span aria-hidden="true" className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${soon ? "bg-gray-200 text-gray-600" : "bg-indigo-100 text-indigo-800"}`}><BookOpen size={22} /></span>}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-base font-bold leading-6 text-gray-900">{course.title}</span>
              {soon ? <span className="mt-0.5 block text-sm text-gray-600">Sắp có bài học</span> : (
                <>
                  <span className="mt-0.5 block text-sm text-gray-600">{course.lessons} bài · đã học {course.done}/{course.total} mục</span>
                  <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-gray-200"><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${(course.done / course.total) * 100}%` }} /></span>
                </>
              )}
            </span>
            {!soon && <span className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-indigo-700">{finished ? "Ôn lại" : course.done > 0 ? "Học tiếp" : "Bắt đầu"}<ChevronRight size={16} aria-hidden="true" /></span>}
          </>
        );
        const box = "flex h-full min-h-24 items-center gap-3 rounded-2xl border p-3.5";
        return <li key={course.id}>{soon ? <div className={`${box} border-dashed border-gray-300`}>{body}</div> : <Link href={course.href} className={`${box} border-gray-200 bg-white transition-colors hover:border-indigo-300 hover:bg-indigo-50/50`}>{body}</Link>}</li>;
      })}
    </ul>
  );
}
