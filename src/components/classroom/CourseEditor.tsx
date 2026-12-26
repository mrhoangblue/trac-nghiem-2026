"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, ChevronLeft, ChevronRight, Eye, EyeOff, FileText, ListChecks, Pencil, PlayCircle, Plus, Presentation, Trash2, type LucideIcon } from "lucide-react";
import ActionMenu from "@/components/ActionMenu";
import { flattenCourseResources } from "@/utils/courseProgress";
import type { ClassCourseLesson, ClassCourseResource, ClassResourceType } from "@/utils/classroomTypes";

const TYPE: Record<ClassResourceType, { label: string; icon: LucideIcon }> = {
  pdf: { label: "Tài liệu", icon: FileText },
  video: { label: "Video", icon: PlayCircle },
  slides: { label: "Slide", icon: Presentation },
  exam: { label: "Bài kiểm tra", icon: ListChecks },
};

type Move = "up" | "down";

/**
 * Trang soạn khóa học. Máy tính: mục lục bên trái, xem trước bên phải.
 * Điện thoại: mục lục chiếm cả trang, bấm một mục mới mở phần xem trước.
 */
export default function CourseEditor({ course, backHref, active, saving, error, viewer, discussion, onSelect, onEditCourse, onDeleteCourse, onLesson, onMoveLesson, onDeleteLesson, onResource, onMoveResource, onDeleteResource }: {
  course: { id: string; title: string; published: boolean; lessons: ClassCourseLesson[] };
  backHref: string;
  active: ClassCourseResource | null;
  saving: boolean;
  error: string | null;
  viewer: ReactNode;
  discussion: ReactNode;
  onSelect: (resourceId: string) => void;
  onEditCourse: () => void;
  onDeleteCourse: () => void;
  /** Không truyền bài học: thêm mới. */
  onLesson: (lesson?: ClassCourseLesson) => void;
  onMoveLesson: (lesson: ClassCourseLesson, direction: Move) => void;
  onDeleteLesson: (lesson: ClassCourseLesson) => void;
  onResource: (lessonId: string, resource?: ClassCourseResource) => void;
  onMoveResource: (lessonId: string, resourceId: string, direction: Move) => void;
  onDeleteResource: (lessonId: string, resourceId: string) => void;
}) {
  const [previewing, setPreviewing] = useState(false);
  const resources = flattenCourseResources(course.lessons);
  const index = resources.findIndex((resource) => resource.id === active?.id);
  const prev = index > 0 ? resources[index - 1] : null;
  const next = index >= 0 ? resources[index + 1] ?? null : null;
  const open = (id: string) => { onSelect(id); setPreviewing(true); };
  const stepClass = "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 hover:bg-gray-100 disabled:opacity-30";

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:min-h-[34rem] lg:flex-col">
      <header className="mb-4 flex shrink-0 items-center gap-1 rounded-2xl border border-gray-200 bg-white py-1.5 pl-1.5 pr-1.5 shadow-[var(--shadow-soft)]">
        <Link href={backHref} aria-label="Quay lại lớp học" title="Quay lại lớp học" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-700 hover:bg-gray-100"><ArrowLeft size={19} aria-hidden="true" /></Link>
        <div className="min-w-0 flex-1 px-1">
          <h1 className="line-clamp-2 font-display text-base font-extrabold leading-6 text-gray-900 sm:text-lg">{course.title}</h1>
          <p className={`flex items-center gap-1.5 text-sm ${course.published ? "text-emerald-700" : "text-amber-800"}`}>{course.published ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}{course.published ? "Học sinh đang thấy" : "Bản nháp, học sinh chưa thấy"}</p>
        </div>
        <ActionMenu label="Thao tác với khóa học" items={[
          { label: course.published ? "Sửa thông tin, ẩn khóa học" : "Sửa thông tin, xuất bản", icon: Pencil, onSelect: onEditCourse },
          { label: "Xóa khóa học", icon: Trash2, danger: true, disabled: saving, onSelect: onDeleteCourse },
        ]} />
      </header>
      {error && <p role="alert" className="mb-4 rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700">{error}</p>}

      <div className="gap-4 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[23rem_minmax(0,1fr)]">
        <section aria-label="Mục lục khóa học" className={`min-h-0 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[var(--shadow-soft)] lg:flex lg:flex-col ${previewing ? "hidden" : ""}`}>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 py-1.5 pl-4 pr-1.5">
            <h2 className="text-sm font-bold text-gray-900">{course.lessons.length} bài · {resources.length} mục</h2>
            <button type="button" onClick={() => onLesson()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50"><Plus size={16} aria-hidden="true" />Thêm bài học</button>
          </div>
          <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain">
            {course.lessons.length === 0 && (
              <div className="px-6 py-12 text-center">
                <p className="font-semibold text-gray-800">Khóa học chưa có bài nào</p>
                <p className="mt-1 text-sm leading-6 text-gray-600">Thêm một bài học, rồi cho tài liệu, video hoặc bài kiểm tra vào trong.</p>
              </div>
            )}
            {course.lessons.map((lesson, lessonIndex) => (
              <section key={lesson.id} aria-label={lesson.title} className="border-b border-gray-200 pb-1.5 last:border-b-0">
                <div className="flex items-center gap-1 bg-gray-50 pl-4 pr-1.5">
                  <h3 className="min-w-0 flex-1 py-2.5 text-[15px] font-bold leading-6 text-gray-900">{lesson.title}</h3>
                  <ActionMenu label={`Thao tác với ${lesson.title}`} items={[
                    { label: "Sửa bài học", icon: Pencil, onSelect: () => onLesson(lesson) },
                    { label: "Đưa lên", icon: ArrowUp, disabled: saving || lessonIndex === 0, onSelect: () => onMoveLesson(lesson, "up") },
                    { label: "Đưa xuống", icon: ArrowDown, disabled: saving || lessonIndex === course.lessons.length - 1, onSelect: () => onMoveLesson(lesson, "down") },
                    { label: "Xóa bài học", icon: Trash2, danger: true, disabled: saving, onSelect: () => onDeleteLesson(lesson) },
                  ]} />
                </div>
                <ol>
                  {lesson.resources.map((resource, resourceIndex) => {
                    const Icon = TYPE[resource.type].icon;
                    const current = resource.id === active?.id;
                    return (
                      <li key={resource.id} className={`flex items-center pr-1.5 ${current ? "lg:bg-brand-50" : ""}`}>
                        <button type="button" aria-current={current ? "true" : undefined} onClick={() => open(resource.id)} className="flex min-h-13 min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-1 text-left hover:text-brand-700">
                          <Icon size={18} aria-hidden="true" className="shrink-0 text-gray-500" />
                          <span className="min-w-0"><span className={`line-clamp-2 text-sm leading-5 ${current ? "font-bold" : "font-semibold"}`}>{resource.title}</span><span className="block text-xs text-gray-600">{TYPE[resource.type].label}{resource.type === "exam" && resource.passScore ? ` · đạt ${String(resource.passScore).replace(".", ",")} điểm` : ""}</span></span>
                        </button>
                        <ActionMenu label={`Thao tác với ${resource.title}`} items={[
                          { label: "Sửa nội dung", icon: Pencil, onSelect: () => onResource(lesson.id, resource) },
                          { label: "Đưa lên", icon: ArrowUp, disabled: saving || resourceIndex === 0, onSelect: () => onMoveResource(lesson.id, resource.id, "up") },
                          { label: "Đưa xuống", icon: ArrowDown, disabled: saving || resourceIndex === lesson.resources.length - 1, onSelect: () => onMoveResource(lesson.id, resource.id, "down") },
                          { label: "Xóa nội dung", icon: Trash2, danger: true, disabled: saving, onSelect: () => onDeleteResource(lesson.id, resource.id) },
                        ]} />
                      </li>
                    );
                  })}
                </ol>
                <button type="button" onClick={() => onResource(lesson.id)} className="ml-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"><Plus size={16} aria-hidden="true" />Thêm nội dung</button>
              </section>
            ))}
          </div>
        </section>

        <section id="course-viewer" aria-label="Xem trước" className={`min-h-0 scroll-mt-20 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[var(--shadow-soft)] lg:flex lg:flex-col ${previewing ? "" : "hidden"}`}>
          <div className="flex shrink-0 items-center gap-1 border-b border-gray-200 px-1.5 py-1.5">
            <button type="button" onClick={() => setPreviewing(false)} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50 lg:hidden"><ArrowLeft size={16} aria-hidden="true" />Mục lục</button>
            <h2 className="min-w-0 flex-1 truncate px-2 text-[15px] font-bold text-gray-900">{active?.title ?? "Xem trước"}</h2>
            <button type="button" disabled={!prev} onClick={() => prev && open(prev.id)} aria-label="Mục trước" className={stepClass}><ChevronLeft size={19} aria-hidden="true" /></button>
            <button type="button" disabled={!next} onClick={() => next && open(next.id)} aria-label="Mục sau" className={stepClass}><ChevronRight size={19} aria-hidden="true" /></button>
          </div>
          <div className="bg-gray-100 lg:min-h-0 lg:flex-1 lg:overflow-hidden">{viewer}</div>
          {discussion && (
            <details className="group shrink-0 border-t border-gray-200">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-gray-800 [&::-webkit-details-marker]:hidden">Hỏi đáp của học sinh về mục này<ChevronRight size={17} aria-hidden="true" className="text-gray-500 transition-transform group-open:rotate-90" /></summary>
              <div className="max-h-[45dvh] overflow-y-auto border-t border-gray-100">{discussion}</div>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
