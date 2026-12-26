import Link from "next/link";
import MathCover from "@/components/MathCover";

export interface StudentCourse { id: string; title: string; href: string; coverImageUrl: string; lessons: number; total: number; done: number }

/** Mỗi chương một bìa đồ thị; học tới đâu chấm vàng chạy tới đó. Điện thoại: hàng ngang. Màn rộng: thẻ đứng. */
export default function StudentCourseList({ courses, narrow = false }: { courses: StudentCourse[]; /** Cột hẹp: luôn dùng hàng ngang. */ narrow?: boolean }) {
  const wide = (classes: string) => (narrow ? "" : classes);
  return (
    <ul className={`grid gap-3 ${wide("sm:grid-cols-2 sm:gap-5 xl:grid-cols-3")}`}>
      {courses.map((course) => {
        const soon = course.total === 0;
        const progress = soon ? 0 : Math.min(1, course.done / course.total);
        const status = soon ? "Sắp có bài học" : progress >= 1 ? "Đã học xong" : course.done > 0 ? `Đã học ${course.done}/${course.total} mục` : `${course.lessons} bài, ${course.total} mục`;
        const box = `flex h-full overflow-hidden rounded-2xl border bg-white ${wide("sm:flex-col")}`;
        const body = (
          <>
            <span aria-hidden="true" className={`relative block w-28 shrink-0 self-stretch overflow-hidden bg-gray-200 ${soon ? "opacity-45 grayscale" : ""} ${wide("sm:h-32 sm:w-full")}`}>
              {course.coverImageUrl
                ? <span className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${JSON.stringify(course.coverImageUrl)})` }} />
                : <MathCover seed={course.id} progress={soon ? undefined : progress} />}
            </span>
            <span className={`flex min-w-0 flex-1 flex-col px-4 py-3 ${wide("sm:p-4")}`}>
              <span className="line-clamp-2 text-[15px] font-bold leading-6 text-gray-900">{course.title}</span>
              <span className="mt-0.5 text-sm text-gray-600">{status}</span>
              {course.coverImageUrl && !soon && <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-gray-200"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${progress * 100}%` }} /></span>}
              {!soon && <span className="mt-auto pt-2 text-sm font-bold text-brand-700">{progress >= 1 ? "Ôn lại" : course.done > 0 ? "Học tiếp" : "Bắt đầu học"}</span>}
            </span>
          </>
        );
        return <li key={course.id}>{soon ? <div className={`${box} min-h-24 border-dashed border-gray-300`}>{body}</div> : <Link href={course.href} className={`${box} min-h-28 border-gray-200 transition hover:border-brand-300 hover:shadow-[var(--shadow-soft)]`}>{body}</Link>}</li>;
      })}
    </ul>
  );
}
