"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { rememberCourse } from "@/lib/viewCache";
import { useAuth } from "@/lib/AuthContext";
import { usePageTitle } from "@/lib/usePageTitle";
import { useStudentMode } from "@/lib/StudentModeContext";
const LessonDiscussion = dynamic(() => import("@/components/classroom/LessonDiscussion"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
const ClassActivityHub = dynamic(() => import("@/components/classroom/ClassActivityHub"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
import ClassTabs from "@/components/classroom/ClassTabs";
const ClassGradebook = dynamic(() => import("@/components/classroom/ClassGradebook"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
const ClassLeaderboard = dynamic(() => import("@/components/classroom/ClassLeaderboard"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
import { readView, writeView } from "@/lib/viewCache";
import { flattenCourseResources, followingStep, stepAfterDone, trackedEmbedUrl, youtubePlaying, youtubeTime, resourceBlocker } from "@/utils/courseProgress";
import { formatClock, resumeSecond, type MomentKind } from "@/utils/lessonMoment";
import { courseExamHref } from "@/utils/courseReturn";
import type {
  ClassCourseLesson,
  ClassCourseResource,
  ClassExamStatus,
  ClassExamSummary,
  ClassResourceType,
  ClassAssignmentView,
} from "@/utils/classroomTypes";
import StateIcon from "@/components/StateIcon";
import ClassExamCard from "@/components/classroom/ClassExamCard";
import StudentExams from "@/components/classroom/StudentExams";
import TeacherOverview from "@/components/classroom/TeacherOverview";
import CourseEditor from "@/components/classroom/CourseEditor";
import { CourseForm, LessonForm, ResourceForm, type CourseDraft, type LessonDraft, type ResourceDraft } from "@/components/classroom/CourseForms";
import ActionMenu from "@/components/ActionMenu";
import { ungraded } from "@/utils/teacherClass";
import ClassOverview, { type OverviewCourse } from "@/components/classroom/ClassOverview";
import CoursePlayer, { CourseDone, CourseFinish, NextButton, WaitButton } from "@/components/classroom/CoursePlayer";
import { readPlace, savePlace, currentMoment, markMoment } from "@/lib/lessonPlace";
import StudentCourseList from "@/components/classroom/StudentCourseList";
import ClassHero, { HeroChip } from "@/components/classroom/ClassHero";
import { ArrowLeft, BookOpen, CheckCircle2, ClipboardList, FileQuestion, LayoutDashboard, ListChecks, Loader2, Pencil, Plus, Trash2, Trophy, Users, ClipboardCheck } from "lucide-react";
const PdfViewer = dynamic(() => import("@/components/classroom/PdfViewer"), { ssr: false, loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang mở tài liệu…</p> });

interface CourseView {
  id: string;
  title: string;
  description: string;
  coverImageUrl: string;
  coverImageKey: string;
  published: boolean;
  lessons: ClassCourseLesson[];
  lessonCount?: number;
  resourceCount?: number;
  completedResourceCount?: number;
  createdAt: string | null;
  updatedAt: string | null;
}

interface ContentResponse {
  class: { id: string; name: string; description: string; teacherName: string; /** Số báo danh của em đang xem. */ studentNumber?: string | null };
  viewerRole: "teacher" | "student";
  courses: CourseView[];
  exams: ClassExamSummary[];
  /** Chỉ giáo viên: đề của lớp để chọn làm một bước trong khóa học. */
  examOptions?: Array<{ id: string; title: string }>;
  progress: Record<string, string[]>;
}

interface Props {
  classId: string;
  teacherMode?: boolean;
  showClassHeader?: boolean;
  courseId?: string;
  management?: ReactNode;
  /** Số yêu cầu vào lớp chờ duyệt, hiện trên tab Học sinh. */
  managementBadge?: number;
  /** Phần thêm dưới sổ điểm (xuất điểm từng đề). */
  gradebookExtra?: ReactNode;
  /** Nút quay lại trong đầu trang lớp (khi showClassHeader). */
  back?: { href: string; label: string };
}

interface StoredUpload {
  key: string;
  url: string;
  contentType: string;
}

const SERVER_UPLOAD_LIMIT = 4 * 1024 * 1024;

async function uploadFileThroughServer(
  file: File,
  folder: "learning-materials" | "course-assets",
  token: string,
): Promise<StoredUpload> {
  const formData = new FormData();
  formData.set("file", file);
  formData.set("folder", folder);
  const response = await fetch("/api/storage/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const payload = (await response.json().catch(() => null)) as Partial<StoredUpload> & { error?: string } | null;
  if (!response.ok || !payload?.key || !payload.url) {
    const messages: Record<string, string> = {
      R2_NOT_READY: "Cloudflare R2 chưa được cấu hình đầy đủ hoặc chưa có public URL.",
      FILE_SIZE_INVALID: "Kích thước file vượt quá giới hạn.",
      FILE_TYPE_UNSUPPORTED: "Định dạng file này chưa được hỗ trợ.",
      DIRECT_UPLOAD_REQUIRED: "File lớn cần upload trực tiếp; hãy cấu hình CORS cho bucket R2.",
    };
    throw new Error(messages[payload?.error ?? ""] ?? "Máy chủ không thể upload file lên R2.");
  }
  return {
    key: payload.key,
    url: payload.url,
    contentType: payload.contentType || file.type || "application/octet-stream",
  };
}

const STATUS_META: Record<ClassExamStatus, { label: string; classes: string; order: number }> = {
  open: { label: "Đang mở", classes: "bg-success-100 text-success-700", order: 0 },
  upcoming: { label: "Sắp mở", classes: "bg-brand-100 text-brand-800", order: 1 },
  closed: { label: "Đã đóng", classes: "bg-gray-100 text-gray-600", order: 2 },
};

function resourceExtension(resource: ClassCourseResource): string {
  const candidate = resource.fileName || resource.url;
  return candidate.split("?")[0].split("#")[0].split(".").pop()?.toLowerCase() ?? "";
}

const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeDesktop(callback: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => false);
}

type PlayerState = "playing" | "paused" | "untracked";
/** Trình phát không trả lời sau chừng này (bị chặn, mạng chậm) thì tính giờ theo thời gian mở trang như trước. */
const PLAYER_REPLY_MS = 15_000;

interface ViewerPlace {
  initialPage: number;
  /** Giây mở lại video đang xem dở. */
  initialTime: number;
  onPage: (page: number) => void;
  onTime: (time: { at: number; of?: number }) => void;
  onFailed: (failed: boolean) => void;
}

function ResourceViewer({ resource, fillViewport = false, contained = false, onPlayer, place, jump }: {
  resource: ClassCourseResource;
  fillViewport?: boolean;
  contained?: boolean;
  /** Màn học bài: chiếm trọn khung, nhớ trang PDF và phút video. */
  place?: ViewerPlace;
  /** Mở đúng phút hoặc trang được nhắc trong hỏi đáp. */
  jump?: { at: number; count: number } | null;
  onPlayer?: (resourceId: string, state: PlayerState) => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [startAt] = useState(place?.initialTime ?? 0);
  const onTime = place?.onTime;
  const trackedUrl = resource.type === "video" && onPlayer ? trackedEmbedUrl(resource.embedUrl, window.location.origin, startAt) : null;
  const resourceId = resource.id;
  useEffect(() => {
    if (!trackedUrl || !onPlayer) return;
    let answered = false;
    const receive = (event: MessageEvent) => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow || event.origin !== new URL(trackedUrl).origin) return;
      answered = true;
      const playing = youtubePlaying(event.data);
      if (playing !== null) onPlayer(resourceId, playing ? "playing" : "paused");
      const time = youtubeTime(event.data);
      if (time) onTime?.(time);
    };
    window.addEventListener("message", receive);
    // Trình phát chỉ báo trạng thái sau khi được "bắt tay"; gọi lại tới khi nó trả lời.
    const hello = window.setInterval(() => {
      if (answered) return window.clearInterval(hello);
      frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: resourceId, channel: "widget" }), new URL(trackedUrl).origin);
    }, 500);
    const giveUp = window.setTimeout(() => { if (!answered) onPlayer(resourceId, "untracked"); }, PLAYER_REPLY_MS);
    return () => { window.removeEventListener("message", receive); window.clearInterval(hello); window.clearTimeout(giveUp); };
  }, [onPlayer, onTime, resourceId, trackedUrl]);
  useEffect(() => {
    if (!jump || !trackedUrl) return;
    const send = (func: string, args: unknown[]) => frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), new URL(trackedUrl).origin);
    send("seekTo", [jump.at, true]);
    send("playVideo", []);
  }, [jump, trackedUrl]);
  const extension = resourceExtension(resource);
  const contentType = resource.contentType?.toLowerCase() ?? "";
  const isImage = contentType.startsWith("image/")
    || ["png", "jpg", "jpeg", "webp", "svg", "gif"].includes(extension);
  const isPdf = contentType === "application/pdf" || extension === "pdf";
  const isOffice = ["doc", "docx", "ppt", "pptx"].includes(extension)
    || resource.provider === "Microsoft Office Online";

  if (isImage) {
    return (
      <div className={`flex items-center justify-center bg-[linear-gradient(45deg,#f3f4f6_25%,transparent_25%),linear-gradient(-45deg,#f3f4f6_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f3f4f6_75%),linear-gradient(-45deg,transparent_75%,#f3f4f6_75%)] bg-[length:24px_24px] bg-[position:0_0,0_12px,12px_-12px,-12px_0] p-4 ${fillViewport ? "h-full min-h-60" : "min-h-72 sm:min-h-[620px]"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={resource.embedUrl} alt={resource.title} className={`${fillViewport ? "max-h-full" : "max-h-[580px]"} max-w-full rounded-lg object-contain shadow-sm`} loading="lazy" />
      </div>
    );
  }

  if (isPdf) {
    // pdf.js hiển thị mọi trang liền mạch, vừa chiều ngang; iframe PDF không cuộn được trên iOS và không hiện trên Android.
    return <PdfViewer url={resource.embedUrl} title={resource.title} contained={Boolean(place) || (fillViewport && contained)} floating={Boolean(place)} jump={jump} initialPage={place?.initialPage} onPage={place?.onPage} onFailed={place?.onFailed} />;
  }

  if (isOffice) {
    return (
      <iframe
        src={resource.embedUrl}
        title={resource.title}
        className={place ? "h-full w-full bg-white" : fillViewport ? "h-[68dvh] min-h-[560px] w-full bg-white lg:h-full lg:min-h-0" : "h-[620px] w-full bg-white sm:h-[780px]"}
        loading="lazy"
        allow="clipboard-read; clipboard-write; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }

  return (
    <iframe
      ref={frameRef}
      src={trackedUrl ?? resource.embedUrl}
      title={resource.title}
      className={place ? `block h-full w-full ${resource.type === "video" ? "bg-black" : "bg-white"}` : resource.type === "video"
        ? `aspect-video w-full bg-black ${fillViewport ? "lg:aspect-auto lg:h-full" : ""}`
        : fillViewport ? "h-[62dvh] min-h-[480px] w-full lg:h-full lg:min-h-0" : "h-[520px] w-full sm:h-[680px]"}
      loading="lazy"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation allow-downloads"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

function resourceToDraft(
  courseId: string,
  lessonId: string,
  resource?: ClassCourseResource,
): ResourceDraft {
  return {
    courseId,
    lessonId,
    resourceId: resource?.id,
    title: resource?.title ?? "",
    description: resource?.description ?? "",
    type: resource?.type ?? "pdf",
    url: resource?.url ?? "",
    source: resource?.source ?? (!resource || resource.storageKey ? "upload" : "link"),
    storageKey: resource?.storageKey ?? "",
    fileName: resource?.fileName ?? "",
    contentType: resource?.contentType ?? "",
    size: resource?.size ?? 0,
    examId: resource?.examId ?? "",
    passScore: resource?.passScore !== undefined ? String(resource.passScore) : "5",
    minSeconds: resource?.minSeconds !== undefined ? String(resource.minSeconds) : "",
  };
}

export default function ClassLearningContent({
  classId,
  teacherMode = false,
  showClassHeader = false,
  courseId,
  management,
  managementBadge = 0,
  gradebookExtra,
  back,
}: Props) {
  const { user } = useAuth();
  const { isStudentMode } = useStudentMode();
  const router = useRouter();
  // ?muc=… : mở đúng nội dung khi quay lại từ bài kiểm tra hoặc bấm thông báo hỏi đáp.
  const requestedResourceId = useSearchParams().get("muc");
  const openedRequestRef = useRef<string | null>(null);
  /** Đã tự chọn nội dung: dữ liệu mới về thì không bị kéo sang mục khác. */
  const [picked, setPicked] = useState(false);
  /** Lời ghi nhận khi vừa học xong trọn một bài, tự ẩn sau vài giây. */
  const [praise, setPraise] = useState<string | null>(null);
  /** Đang hiện màn học xong chương. */
  const [finish, setFinish] = useState<{ next: { title: string; href: string } | null } | null>(null);
  const [rawData, setData] = useState<ContentResponse | null>(null);
  // Giáo viên bật Chế độ học sinh ở trang lớp của học sinh: hiện đúng như học
  // sinh (ẩn khóa học nháp, khóa bài theo thứ tự) và chỉ giữ tiến độ tạm thời.
  const previewAsStudent = !teacherMode && isStudentMode && rawData?.viewerRole === "teacher";
  const data = useMemo<ContentResponse | null>(() => {
    if (!rawData || !previewAsStudent) return rawData;
    return { ...rawData, viewerRole: "student", courses: rawData.courses.filter((course) => course.published !== false) };
  }, [rawData, previewAsStudent]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingResource, setUploadingResource] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [courseDraft, setCourseDraft] = useState<CourseDraft | null>(null);
  const [lessonDraft, setLessonDraft] = useState<LessonDraft | null>(null);
  const [resourceDraft, setResourceDraft] = useState<ResourceDraft | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeResourceId, setActiveResourceId] = useState<string | null>(null);
  const [examFilter, setExamFilter] = useState<"all" | ClassExamStatus>("all");
  const [examSort, setExamSort] = useState<"status" | "newest" | "oldest">("status");
  const curriculumScrollRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();

  // Trên điện thoại, đổi nội dung thì đưa tài liệu lên đầu màn hình thay vì để học sinh tự cuộn tìm.
  const revealViewer = useCallback(() => {
    if (window.matchMedia(DESKTOP_QUERY).matches) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const viewer = document.getElementById("course-viewer");
      if (!viewer) return;
      window.scrollTo({ top: viewer.getBoundingClientRect().top + window.scrollY - 76, behavior: "smooth" });
    }));
  }, []);

  const selectResource = useCallback((resourceId: string) => {
    setPicked(true);
    setActiveResourceId(resourceId);
    setError(null);
    setPraise(null);
    setFinish(null);
    if (user && courseId) savePlace(user.uid, courseId, { resourceId });
    revealViewer();
  }, [courseId, revealViewer, user]);

  useEffect(() => {
    if (!activeResourceId) return;
    const row = curriculumScrollRef.current?.querySelector<HTMLElement>(`[data-resource="${activeResourceId}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [activeResourceId]);

  // Mở lại lớp: hiện ngay bản vừa xem rồi cập nhật ngầm, không bắt chờ vòng xoay.
  const viewKey = `class:${classId}:${courseId ?? ""}:${teacherMode ? "teacher" : "student"}`;
  const loadContent = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const token = await user.getIdToken();
      const courseQuery = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
      const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/content${courseQuery}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as ContentResponse | { error?: string } | null;
      if (!response.ok || !payload || !("courses" in payload)) {
        // Bị rời lớp thì không để lại bản cũ trên màn hình.
        if (response.status === 403 || response.status === 404) setData(null);
        throw new Error(response.status === 403 ? "Tài khoản này không có quyền xem nội dung lớp." : "Không thể tải nội dung lớp học.");
      }
      // Giữ nguyên tham chiếu khi không có gì đổi, để bài đang xem không bị nhảy về bài đầu.
      setData((previous) => (previous && JSON.stringify(previous) === JSON.stringify(payload) ? previous : payload));
      writeView(user.uid, viewKey, payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Không thể tải nội dung lớp học.");
    } finally {
      setLoading(false);
    }
  }, [classId, courseId, user, viewKey]);

  useEffect(() => {
    queueMicrotask(() => {
      const cached = user ? readView<ContentResponse>(user.uid, viewKey) : null;
      setData(cached);
      setLoading(!cached);
      void loadContent();
    });
  }, [loadContent, user, viewKey]);

  // Bài tập cho tab Tổng quan và số đếm trên thanh tab; tab Bài tập tự tải bản đầy đủ.
  const [assignments, setAssignments] = useState<ClassAssignmentView[] | null>(null);
  const [assignmentsVersion, setAssignmentsVersion] = useState(0);
  const [assignmentsFailed, setAssignmentsFailed] = useState(false);
  useEffect(() => {
    if (!user || courseId) return;
    let cancelled = false;
    const key = `class-assignments:${classId}`;
    void (async () => {
      const cached = readView<ClassAssignmentView[]>(user.uid, key);
      await Promise.resolve();
      if (!cancelled) setAssignments(cached);
      try {
        const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/activity?section=assignments`, {
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
          cache: "no-store",
        });
        const payload = await response.json().catch(() => null) as { assignments?: ClassAssignmentView[] } | null;
        const rows = response.ok && Array.isArray(payload?.assignments) ? payload.assignments : null;
        if (!cancelled) { setAssignments(rows ?? cached); setAssignmentsFailed(!rows); }
        // Link tải file hết hạn sau vài phút và tab Tổng quan không cần, nên không lưu.
        if (rows) writeView(user.uid, key, rows.map((item) => ({
          ...item, attachment: undefined, submissions: undefined, missingStudents: undefined,
          mySubmission: item.mySubmission ? { ...item.mySubmission, files: [] } : item.mySubmission,
        })));
      } catch {
        if (!cancelled) { setAssignments(cached); setAssignmentsFailed(true); }
      }
    })();
    return () => { cancelled = true; };
  }, [assignmentsVersion, classId, courseId, user]);

  const mutate = async (method: "POST" | "PATCH" | "DELETE", body?: object, query = "") => {
    if (!user) throw new Error("Phiên đăng nhập đã hết hạn.");
    const token = await user.getIdToken();
    const response = await fetch(
      `/api/classes/${encodeURIComponent(classId)}/content${query}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      const messages: Record<string, string> = {
        INVALID_URL: "Liên kết không hợp lệ. Hãy dùng liên kết http hoặc https có quyền xem.",
        VIDEO_EMBED_REQUIRED: "Video chỉ hỗ trợ YouTube, Vimeo hoặc Google Drive có quyền xem.",
        RESOURCE_LIMIT: "Mỗi bài học hỗ trợ tối đa 100 tài nguyên.",
        LESSON_LIMIT: "Mỗi khóa học hỗ trợ tối đa 100 bài học.",
        LESSON_NOT_FOUND: "Không tìm thấy bài học. Vui lòng tải lại trang.",
        FORBIDDEN: "Bạn không có quyền thay đổi nội dung lớp này.",
        INVALID_INPUT: "Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.",
      };
      throw new Error(messages[payload?.error ?? ""] ?? "Không thể lưu thay đổi. Vui lòng thử lại.");
    }
  };

  const saveCourse = async () => {
    if (!courseDraft?.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (courseDraft.id) {
        await mutate("PATCH", {
          action: "update_course",
          courseId: courseDraft.id,
          title: courseDraft.title,
          description: courseDraft.description,
          coverImageUrl: courseDraft.coverImageUrl,
          coverImageKey: courseDraft.coverImageKey,
          published: courseDraft.published,
        });
      } else {
        await mutate("POST", {
          title: courseDraft.title,
          description: courseDraft.description,
          coverImageUrl: courseDraft.coverImageUrl,
          coverImageKey: courseDraft.coverImageKey,
          published: courseDraft.published,
        });
      }
      setCourseDraft(null);
      await loadContent();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Không thể lưu khóa học.");
    } finally {
      setSaving(false);
    }
  };

  const saveResource = async () => {
    if (!resourceDraft?.title.trim()) return;
    const isExamStep = resourceDraft.type === "exam";
    if (isExamStep ? !resourceDraft.examId : !resourceDraft.url.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await mutate("PATCH", {
        action: "save_resource",
        courseId: resourceDraft.courseId,
        lessonId: resourceDraft.lessonId,
        resourceId: resourceDraft.resourceId,
        title: resourceDraft.title,
        description: resourceDraft.description,
        type: resourceDraft.type,
        url: resourceDraft.url,
        source: isExamStep ? "link" : resourceDraft.source,
        storageKey: resourceDraft.storageKey,
        fileName: resourceDraft.fileName,
        contentType: resourceDraft.contentType,
        size: resourceDraft.size,
        ...(isExamStep
          ? { examId: resourceDraft.examId, passScore: Number(resourceDraft.passScore.replace(",", ".")) }
          : { minSeconds: resourceDraft.minSeconds.trim() === "" ? null : Number(resourceDraft.minSeconds) }),
      });
      setResourceDraft(null);
      await loadContent();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Không thể lưu tài nguyên.");
    } finally {
      setSaving(false);
    }
  };

  const uploadResourceFile = async (file: File | null) => {
    if (!file || !user || !resourceDraft) return;
    if (resourceDraft.type === "video" || file.type.startsWith("video/")) {
      setError("Video chỉ hỗ trợ liên kết embed từ YouTube, Vimeo hoặc Google Drive.");
      return;
    }
    setUploadingResource(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/storage/presign", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentType: file.type, size: file.size, folder: "learning-materials" }),
      });
      const payload = (await response.json().catch(() => null)) as { uploadUrl?: string; url?: string; key?: string; contentType?: string; error?: string } | null;
      if (!response.ok || !payload?.uploadUrl || !payload.url || !payload.key) {
        const messages: Record<string, string> = {
          R2_NOT_READY: "Cloudflare R2 chưa được cấu hình đầy đủ hoặc chưa có public URL.",
          FILE_SIZE_INVALID: "File phải nhỏ hơn 100 MB.",
          FILE_TYPE_UNSUPPORTED: "Định dạng file này chưa được hỗ trợ.",
        };
        throw new Error(messages[payload?.error ?? ""] ?? "Không thể upload file lên R2.");
      }
      let stored: StoredUpload = {
        key: payload.key,
        url: payload.url,
        contentType: payload.contentType || file.type || "application/octet-stream",
      };
      try {
        const uploadResponse = await fetch(payload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": stored.contentType },
          body: file,
        });
        if (!uploadResponse.ok) throw new Error(`R2_UPLOAD_${uploadResponse.status}`);
      } catch (directUploadError) {
        const isLocalhost = ["localhost", "127.0.0.1", "0.0.0.0"].includes(window.location.hostname);
        if (!isLocalhost && file.size > SERVER_UPLOAD_LIMIT) {
          console.error("Direct learning-material upload failed:", directUploadError);
          throw new Error("R2 đang chặn upload trực tiếp. File lớn cần thêm tên miền website vào CORS của bucket R2.");
        }
        stored = await uploadFileThroughServer(file, "learning-materials", token);
      }
      const inferredType: ClassResourceType = /\.pptx?$/i.test(file.name) ? "slides" : "pdf";
      setResourceDraft((current) => current ? {
        ...current,
        url: stored.url,
        type: inferredType,
        source: "upload",
        storageKey: stored.key,
        fileName: file.name,
        contentType: stored.contentType,
        size: file.size,
        title: current.title || file.name.replace(/\.[^.]+$/, ""),
      } : current);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Không thể upload file.");
    } finally {
      setUploadingResource(false);
    }
  };

  const uploadCourseCover = async (file: File | null) => {
    if (!file || !user || !courseDraft) return;
    setUploadingCover(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/storage/presign", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentType: file.type, size: file.size, folder: "course-assets" }),
      });
      const payload = (await response.json().catch(() => null)) as {
        uploadUrl?: string;
        url?: string;
        key?: string;
        contentType?: string;
        error?: string;
      } | null;
      if (!response.ok || !payload?.uploadUrl || !payload.url || !payload.key) {
        const messages: Record<string, string> = {
          R2_NOT_READY: "Cloudflare R2 chưa được cấu hình đầy đủ hoặc chưa có public URL.",
          FILE_SIZE_INVALID: "Ảnh bìa phải nhỏ hơn 8 MB.",
          FILE_TYPE_UNSUPPORTED: "Ảnh bìa hỗ trợ PNG, JPG, JPEG hoặc WebP.",
        };
        throw new Error(messages[payload?.error ?? ""] ?? "Không thể chuẩn bị vùng upload ảnh bìa.");
      }
      let stored: StoredUpload = {
        key: payload.key,
        url: payload.url,
        contentType: payload.contentType || file.type || "application/octet-stream",
      };
      try {
        const uploadResponse = await fetch(payload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": stored.contentType },
          body: file,
        });
        if (!uploadResponse.ok) throw new Error(`R2_UPLOAD_${uploadResponse.status}`);
      } catch (directUploadError) {
        const isLocalhost = ["localhost", "127.0.0.1", "0.0.0.0"].includes(window.location.hostname);
        if (!isLocalhost && file.size > SERVER_UPLOAD_LIMIT) {
          console.error("Direct course-cover upload failed:", directUploadError);
          throw new Error("R2 đang chặn upload trực tiếp. Ảnh lớn cần thêm tên miền website vào CORS của bucket R2.");
        }
        stored = await uploadFileThroughServer(file, "course-assets", token);
      }
      setCourseDraft((current) => current ? {
        ...current,
        coverImageUrl: stored.url,
        coverImageKey: stored.key,
      } : current);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Không thể upload ảnh bìa.");
    } finally {
      setUploadingCover(false);
    }
  };

  const saveLesson = async () => {
    if (!lessonDraft?.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await mutate("PATCH", {
        action: "save_lesson",
        courseId: lessonDraft.courseId,
        lessonId: lessonDraft.lessonId,
        title: lessonDraft.title,
        description: lessonDraft.description,
      });
      setLessonDraft(null);
      await loadContent();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Không thể lưu bài học.");
    } finally {
      setSaving(false);
    }
  };

  const deleteCourse = async (course: CourseView) => {
    if (!window.confirm(`Xóa khóa học “${course.title}” và toàn bộ tài nguyên bên trong?`)) return;
    setSaving(true);
    try {
      await mutate("DELETE", undefined, `?courseId=${encodeURIComponent(course.id)}`);
      if (courseId) {
        router.replace(teacherMode ? `/teacher/classes/${classId}` : `/student/classes/${classId}`);
      } else {
        await loadContent();
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Không thể xóa khóa học.");
    } finally {
      setSaving(false);
    }
  };

  const resourceAction = async (
    courseId: string,
    lessonId: string,
    resourceId: string,
    action: "delete_resource" | "move_resource",
    direction?: "up" | "down",
  ) => {
    if (action === "delete_resource" && !window.confirm("Xóa tài nguyên này khỏi khóa học?")) return;
    setSaving(true);
    try {
      await mutate("PATCH", { action, courseId, lessonId, resourceId, direction });
      await loadContent();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Không thể cập nhật tài nguyên.");
    } finally {
      setSaving(false);
    }
  };

  const lessonAction = async (
    courseId: string,
    lesson: ClassCourseLesson,
    action: "delete_lesson" | "move_lesson",
    direction?: "up" | "down",
  ) => {
    if (
      action === "delete_lesson" &&
      !window.confirm(`Xóa bài học “${lesson.title}” cùng ${lesson.resources.length} tài nguyên bên trong?`)
    ) return;
    setSaving(true);
    try {
      await mutate("PATCH", { action, courseId, lessonId: lesson.id, direction });
      await loadContent();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Không thể cập nhật bài học.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!courseId || !data?.courses[0]) return;
    const course = data.courses[0];
    const resources = flattenCourseResources(course.lessons);
    const completed = new Set(data?.progress[course.id] ?? []);
    const unlocked = (id: string) => resourceBlocker(course.lessons, id, completed) === null;
    const firstAvailable = resources.find((resource) => !completed.has(resource.id) && unlocked(resource.id));
    const usable = (id: string | null) => {
      if (!id || !resources.some((resource) => resource.id === id)) return false;
      return data.viewerRole === "teacher" || unlocked(id);
    };
    const openRequested = requestedResourceId !== openedRequestRef.current && usable(requestedResourceId);
    if (openRequested) openedRequestRef.current = requestedResourceId;
    // Lần trước đang mở mục nào thì vào lại đúng mục đó.
    const left = user ? readPlace(user.uid, course.id).resourceId ?? null : null;
    queueMicrotask(() => {
      setSelectedCourseId(course.id);
      if (openRequested) setPicked(true);
      setActiveResourceId((current) => openRequested ? requestedResourceId
        : picked && usable(current) ? current
        : usable(left) ? left
        : firstAvailable?.id ?? resources[0]?.id ?? null);
    });
  }, [courseId, data, picked, requestedResourceId, user]);

  /** Màn học xong chương, kèm chương kế còn bài để học. */
  const showFinish = (course: CourseView) => {
    if (!user) return;
    const pickNext = (list: CourseView[]) => {
      const at = list.findIndex((item) => item.id === course.id);
      const open = [...list.slice(at + 1), ...list.slice(0, Math.max(0, at))].find((item) => item.id !== course.id && (item.resourceCount ?? 0) > (item.completedResourceCount ?? 0));
      return open ? { title: open.title, href: `/student/classes/${classId}/courses/${open.id}` } : null;
    };
    const known = readView<ContentResponse>(user.uid, `class:${classId}::student`)?.courses;
    setPraise(null);
    setFinish({ next: known ? pickNext(known) : null });
    if (known) return;
    // Mở thẳng từ trang Hôm nay thì chưa có danh sách chương: hỏi thêm một lần, lỗi thì thôi.
    void (async () => {
      try {
        const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/content`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
        const payload = await response.json() as ContentResponse;
        if (response.ok) setFinish((current) => current && { next: pickNext(payload.courses) });
      } catch { /* vẫn còn nút Về lớp học */ }
    })();
  };

  /** Vừa xong một mục: sang mục chưa học kế tiếp, ghi nhận khi trọn bài hoặc trọn chương. */
  const moveOn = (course: CourseView, resource: ClassCourseResource, done: ReadonlySet<string>) => {
    const nextId = stepAfterDone(course.lessons, resource.id, done);
    if (!nextId) { showFinish(course); return; }
    const lesson = course.lessons.find((item) => item.resources.some((entry) => entry.id === resource.id));
    selectResource(nextId);
    if (lesson?.resources.every((entry) => entry.id === resource.id || done.has(entry.id))) setPraise(`Em đã học xong “${lesson.title}”.`);
  };

  const completeResource = async (course: CourseView, resource: ClassCourseResource) => {
    if (!user) return;
    if (previewAsStudent) {
      setData((previous) => previous && {
        ...previous,
        progress: { ...previous.progress, [course.id]: [...new Set([...(previous.progress[course.id] ?? []), resource.id])] },
      });
      moveOn(course, resource, new Set(data?.progress[course.id] ?? []));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch(
        `/api/classes/${encodeURIComponent(classId)}/content/progress`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ courseId: course.id, resourceId: resource.id }),
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | { completedResourceIds?: string[]; error?: string }
        | null;
      if (!response.ok || !Array.isArray(payload?.completedResourceIds)) {
        const detail = payload as { error?: string; best?: number; passScore?: number; watchedSeconds?: number; requiredSeconds?: number } | null;
        const score = (value?: number) => String(value ?? 0).replace(".", ",");
        const messages: Record<string, string> = {
          PREREQUISITE_REQUIRED: "Em cần học xong nội dung đứng trước đã.",
          WATCH_MORE: `Em cần xem thêm ${Math.max(1, (detail?.requiredSeconds ?? 0) - (detail?.watchedSeconds ?? 0))} giây nữa mới hoàn thành được nội dung này.`,
          EXAM_NOT_TAKEN: "Em chưa làm bài kiểm tra này. Bấm \"Làm bài kiểm tra\", nộp bài rồi quay lại đây.",
          EXAM_AWAITING_GRADING: "Bài của em đang chờ giáo viên chấm. Có điểm rồi em quay lại để mở bài tiếp.",
          EXAM_BELOW_PASS: `Điểm cao nhất của em là ${score(detail?.best)}, chưa đạt điểm sàn ${score(detail?.passScore)}. Em làm lại bài kiểm tra nhé.`,
        };
        throw new Error(messages[detail?.error ?? ""] ?? "Không thể lưu tiến độ. Vui lòng thử lại.");
      }

      setPicked(true);
      await loadContent();
      moveOn(course, resource, new Set(payload.completedResourceIds));
    } catch (progressError) {
      setError(progressError instanceof Error ? progressError.message : "Không thể lưu tiến độ.");
    } finally {
      setSaving(false);
    }
  };

  // Mục đang khóa mà em vừa bấm: hiện trọn lý do thay vì không phản hồi.
  const selectedCourse = useMemo(
    () => data?.courses.find((course) => course.id === selectedCourseId)
      ?? (courseId ? data?.courses[0] ?? null : null),
    [courseId, data?.courses, selectedCourseId],
  );
  const activeResource = useMemo(
    () => selectedCourse
      ? flattenCourseResources(selectedCourse.lessons).find((resource) => resource.id === activeResourceId) ?? null
      : null,
    [activeResourceId, selectedCourse],
  );
  // Nhớ chương đang mở để trang Hôm nay đưa em học tiếp đúng chỗ.
  useEffect(() => {
    if (!user || !selectedCourse || data?.viewerRole !== "student") return;
    const total = flattenCourseResources(selectedCourse.lessons).length;
    if (total) rememberCourse(user.uid, {
      id: selectedCourse.id, title: selectedCourse.title, href: `/student/classes/${classId}/courses/${selectedCourse.id}`, coverImageUrl: selectedCourse.coverImageUrl,
      lessons: selectedCourse.lessons.length, total, done: (data.progress[selectedCourse.id] ?? []).length,
    });
  }, [user, selectedCourse, data, classId]);
  const activeLesson = useMemo(
    () => selectedCourse?.lessons.find((lesson) =>
      lesson.resources.some((resource) => resource.id === activeResourceId),
    ) ?? null,
    [activeResourceId, selectedCourse],
  );

  // Tài liệu chưa mở được thì không tính giờ học.
  const [failedResourceId, setFailedResourceId] = useState<string | null>(null);
  const [jump, setJump] = useState<{ resourceId: string; at: number; count: number } | null>(null);
  const viewerPlace = useMemo(() => {
    if (!user || !courseId || !activeResourceId) return undefined;
    const place = readPlace(user.uid, courseId);
    let saved = 0;
    let length: number | undefined;
    return {
      initialPage: place.pages?.[activeResourceId] ?? 1,
      initialTime: resumeSecond(place.times?.[activeResourceId]),
      onPage: (number: number) => { markMoment(activeResourceId, number); savePlace(user.uid, courseId, { page: { resourceId: activeResourceId, number } }); },
      onTime: ({ at, of }: { at: number; of?: number }) => {
        markMoment(activeResourceId, at);
        length = of ?? length; // độ dài chỉ được báo một lần lúc đầu
        // Trình phát báo vài lần mỗi giây; ghi lại mỗi khi lệch 5 giây.
        if (at > 0 && Math.abs(at - saved) >= 5) { saved = at; savePlace(user.uid, courseId, { time: { resourceId: activeResourceId, at, of: length } }); }
      },
      onFailed: (failed: boolean) => setFailedResourceId(failed ? activeResourceId : null),
    };
  }, [activeResourceId, courseId, user]);
  const lessonScreen = Boolean(courseId && !teacherMode && (loading || data));
  useEffect(() => {
    if (!lessonScreen) return;
    document.body.dataset.lesson = "1";
    return () => { delete document.body.dataset.lesson; };
  }, [lessonScreen]);

  // Nhịp báo đang xem: máy chủ tự cộng thời gian thật, chỉ khi tab đang hiển thị.
  const [watch, setWatch] = useState<{ resourceId: string; seconds: number; required: number; at: number } | null>(null);
  const [clock, setClock] = useState(0);
  const heartbeatCourseId = selectedCourse?.id;
  const heartbeatResourceId = activeResource && activeResource.embedUrl && activeResource.type !== "exam" ? activeResource.id : null;
  const heartbeatDone = Boolean(heartbeatCourseId && heartbeatResourceId && (data?.progress[heartbeatCourseId] ?? []).includes(heartbeatResourceId));
  const heartbeatActive = Boolean(user && data?.viewerRole === "student" && !previewAsStudent && heartbeatCourseId && heartbeatResourceId && !heartbeatDone && failedResourceId !== heartbeatResourceId);
  // Video YouTube: chỉ tính giờ khi đang phát. Tài liệu và video nơi khác: tính khi trang đang mở.
  const [player, setPlayer] = useState<{ resourceId: string; state: PlayerState; started: boolean } | null>(null);
  const reportPlayer = useCallback((resourceId: string, state: PlayerState) => {
    setPlayer((current) => current?.resourceId === resourceId && current.state === state ? current
      : { resourceId, state, started: state === "playing" || (current?.resourceId === resourceId && current.started) });
  }, []);
  const playerState = player && player.resourceId === heartbeatResourceId ? player.state : null;
  const waitingForPlay = Boolean(heartbeatActive && activeResource?.type === "video" && trackedEmbedUrl(activeResource.embedUrl, "https://x")
    && playerState !== "playing" && playerState !== "untracked");
  useEffect(() => {
    if (!heartbeatActive || !user || !heartbeatCourseId || !heartbeatResourceId) return;
    let stopped = false;
    let timer = 0;
    const beat = async (mode?: "peek" | "start") => {
      if (document.visibilityState !== "visible") return 10;
      try {
        const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/content/progress`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
          body: JSON.stringify({ courseId: heartbeatCourseId, resourceId: heartbeatResourceId, heartbeat: true, mode }),
        });
        const payload = await response.json().catch(() => null) as { watchedSeconds?: number; requiredSeconds?: number } | null;
        if (response.ok && typeof payload?.watchedSeconds === "number") {
          setWatch({ resourceId: heartbeatResourceId, seconds: payload.watchedSeconds, required: payload.requiredSeconds ?? 0, at: Date.now() });
          setClock(Date.now());
          return Math.max(0, (payload.requiredSeconds ?? 0) - payload.watchedSeconds);
        }
      } catch { /* mất mạng: nhịp sau sẽ thử lại */ }
      return 10;
    };
    // Gần đủ giờ thì báo đúng lúc đủ, không bắt em chờ tròn nhịp 10 giây. Máy chủ không cộng quãng dưới 5 giây.
    const run = async (mode?: "start") => {
      const left = await beat(mode);
      if (!stopped && left > 0) timer = window.setTimeout(() => void run(), Math.min(10, Math.max(5, left)) * 1000 + 200);
    };
    if (waitingForPlay) { void beat("peek"); return; }
    void run("start");
    // Đếm từng giây cho em thấy đồng hồ đang chạy.
    const ticker = window.setInterval(() => setClock(Date.now()), 1000);
    // Dừng video hoặc chuyển nội dung: cộng nốt quãng vừa xem.
    return () => { stopped = true; window.clearTimeout(timer); window.clearInterval(ticker); void beat(); };
  }, [classId, heartbeatActive, heartbeatCourseId, heartbeatResourceId, user, waitingForPlay]);

  // Mở bước kiểm tra hoặc quay lại sau khi nộp: tự hỏi kết quả, em không phải bấm.
  const [examCheck, setExamCheck] = useState<{ resourceId: string; state: "none" | "waiting" | "below"; best?: number } | null>(null);
  const examTodoId = user && data?.viewerRole === "student" && !previewAsStudent && selectedCourse && activeResource?.type === "exam" && activeResource.embedUrl
    && !(data.progress[selectedCourse.id] ?? []).includes(activeResource.id) ? activeResource.id : null;
  const examCourseId = selectedCourse?.id;
  useEffect(() => {
    if (!examTodoId || !examCourseId || !user) return;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/content/progress`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
          body: JSON.stringify({ courseId: examCourseId, resourceId: examTodoId }),
        });
        const payload = await response.json().catch(() => null) as { error?: string; best?: number } | null;
        if (stopped) return;
        if (response.ok) { setPicked(true); setPraise("Em đã qua bài kiểm tra."); await loadContent(); return; }
        const state = payload?.error === "EXAM_BELOW_PASS" ? "below" : payload?.error === "EXAM_AWAITING_GRADING" ? "waiting" : payload?.error === "EXAM_NOT_TAKEN" ? "none" : null;
        if (state) setExamCheck({ resourceId: examTodoId, state, best: payload?.best });
      } catch { /* mất mạng: em vẫn bấm Kiểm tra kết quả được */ }
    };
    void check();
    document.addEventListener("visibilitychange", check);
    return () => { stopped = true; document.removeEventListener("visibilitychange", check); };
  }, [classId, examCourseId, examTodoId, loadContent, user]);

  useEffect(() => {
    if (!praise) return;
    const timer = window.setTimeout(() => setPraise(null), 6000);
    return () => window.clearTimeout(timer);
  }, [praise]);

  usePageTitle((courseId && data?.courses[0]?.title) || data?.class.name);

  const visibleExams = useMemo(() => {
    const filtered = (data?.exams ?? []).filter((exam) => examFilter === "all" || exam.status === examFilter);
    return [...filtered].sort((a, b) => {
      const createdA = a.createdAt ? Date.parse(a.createdAt) : 0;
      const createdB = b.createdAt ? Date.parse(b.createdAt) : 0;
      if (examSort === "newest") return createdB - createdA;
      if (examSort === "oldest") return createdA - createdB;
      return STATUS_META[a.status].order - STATUS_META[b.status].order || createdB - createdA;
    });
  }, [data?.exams, examFilter, examSort]);

  if (loading && courseId && !teacherMode) {
    return (
      <div role="status" className="fixed inset-0 z-40 grid grid-rows-[auto_minmax(0,1fr)_auto] bg-white">
        <div aria-hidden="true" className="flex h-[3.25rem] items-center gap-3 border-b border-gray-200 px-4"><span className="h-5 w-5 rounded bg-gray-200" /><span className="h-4 w-48 rounded bg-gray-200" /></div>
        <p className="flex items-center justify-center gap-2 bg-gray-100 text-base font-semibold text-gray-700"><Loader2 size={18} aria-hidden="true" className="animate-spin" />Đang mở bài học…</p>
        <div aria-hidden="true" className="flex h-14 items-center justify-end border-t border-gray-200 px-4"><span className="h-11 w-40 rounded-xl bg-gray-200" /></div>
      </div>
    );
  }
  if (loading) {
    return (
      <div role="status" aria-label="Đang tải lớp học" className="space-y-4 motion-safe:animate-pulse">
        {/* Đúng chỗ của bìa lớp, thanh tab và thẻ đầu tiên, để lúc có dữ liệu trang không giật. */}
        <div className="h-[4.5rem] rounded-2xl bg-indigo-200 sm:h-[5.25rem]" />
        <div className="h-[3.75rem] rounded-2xl bg-white" />
        <div className="h-48 rounded-3xl bg-indigo-100" />
        <div className="space-y-3">{[0, 1, 2].map((item) => <div key={item} className="h-20 rounded-2xl bg-white" />)}</div>
        <span className="sr-only">Đang tải lớp học…</span>
      </div>
    );
  }

  if (!data) {
    return <>
      {back && <Link href={back.href} className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"><ArrowLeft size={15} aria-hidden="true" />{back.label}</Link>}
      <div className="rounded-2xl border border-danger-200 bg-danger-50 p-5 text-sm text-danger-700">
        <p role="alert">{error}</p>
        <button type="button" onClick={() => void loadContent()} className="mt-3 min-h-11 rounded-xl border border-danger-200 bg-white px-4 font-semibold">Thử lại</button>
      </div>
    </>;
  }

  const canEdit = teacherMode && data.viewerRole === "teacher";
  const isStudentViewer = data.viewerRole === "student";
  if (courseId && !teacherMode) {
    const backHref = `/student/classes/${classId}?tab=courses`;
    if (!selectedCourse) return <CoursePlayer courseId={courseId} courseTitle="Khóa học" backHref={backHref} lessons={[]} completed={new Set()} locks={false} active={null} prev={null} onSelect={selectResource} videoLayout={false} discussion={null} action={null} notice={null} error={error} onDismissError={() => setError(null)} viewer={<p className="p-8 text-center text-base text-gray-700">Chưa có nội dung.</p>} />;
    const resources = flattenCourseResources(selectedCourse.lessons);
    const completed = new Set(data.progress[selectedCourse.id] ?? []);
    const index = resources.findIndex((resource) => resource.id === activeResource?.id);
    const following = !activeResource ? null
      : isStudentViewer ? followingStep(selectedCourse.lessons, activeResource.id, completed)
      : resources[index + 1] ? { kind: "next" as const, id: resources[index + 1].id } : null;
    const isExam = activeResource?.type === "exam";
    const todo = Boolean(isStudentViewer && activeResource && !completed.has(activeResource.id));
    const mine = watch && watch.resourceId === activeResource?.id ? watch : null;
    const confirmed = mine ? Math.max(0, mine.required - mine.seconds) : 0;
    // Đếm lùi trên máy; giây cuối giữ lại tới khi máy chủ xác nhận đủ giờ.
    const ticking = heartbeatActive && !waitingForPlay && mine ? Math.floor(Math.max(0, clock - mine.at) / 1000) : 0;
    const remaining = isExam || previewAsStudent || confirmed === 0 ? 0 : Math.max(1, Math.ceil(confirmed) - ticking);
    const failed = failedResourceId === activeResource?.id;
    const checked = isExam && examCheck?.resourceId === activeResource?.id ? examCheck : null;
    const resumeAt = activeResource?.type === "video" && !(player?.resourceId === activeResource.id && player.started) ? viewerPlace?.initialTime ?? 0 : 0;
    const notice = finish ? null : praise
      ?? (resumeAt > 0 ? `Bấm phát để xem tiếp từ phút ${formatClock(resumeAt)}.`
      : todo && !isExam && remaining > 0 && waitingForPlay ? "Bấm phát video để bắt đầu tính giờ." : null);
    const momentKind: MomentKind | null = !activeResource?.embedUrl || !viewerPlace ? null
      : activeResource.type === "video" ? (trackedEmbedUrl(activeResource.embedUrl, "https://x") ? "video" : null)
      : activeResource.contentType === "application/pdf" || resourceExtension(activeResource) === "pdf" ? "pdf" : null;
    const moment = momentKind && activeResource ? {
      kind: momentKind,
      current: () => currentMoment(activeResource.id),
      open: (at: number) => setJump((last) => ({ resourceId: activeResource.id, at, count: (last?.count ?? 0) + 1 })),
    } : undefined;
    const discussion = activeLesson && activeResource && (
      <LessonDiscussion key={`${activeLesson.id}:${activeResource.id}`} classId={classId} courseId={selectedCourse.id} lessonId={activeLesson.id} resourceId={activeResource.id} contextLabel={activeResource.title} persistent hideHeader moment={moment} />
    );
    const viewer = finish ? (
      <CourseFinish courseId={selectedCourse.id} title={selectedCourse.title} total={resources.length} backHref={backHref} next={finish.next} />
    ) : !activeResource ? (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-white p-8 text-center text-base text-gray-700"><StateIcon icon="book" tone="muted" size="sm" />{resources.length ? "Chọn một mục trong Mục lục để bắt đầu." : "Thầy cô chưa thêm nội dung cho khóa học này."}</div>
    ) : isExam ? (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 bg-white px-5 py-8 text-center">
        <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-2xl bg-indigo-100 text-indigo-800"><ClipboardCheck size={30} /></span>
        <div>
          <p className="font-display text-xl font-extrabold text-gray-900">{activeResource.title}</p>
          <p className="mt-1 text-base leading-7 text-gray-700">{activeResource.passScore ? <>Đạt từ <b>{String(activeResource.passScore).replace(".", ",")}</b> điểm để mở mục tiếp theo.</> : "Nộp bài là mở được mục tiếp theo."}</p>
        </div>
        {isStudentViewer && !todo && <p className="inline-flex items-center gap-2 text-base font-semibold text-emerald-800"><CheckCircle2 size={19} aria-hidden="true" />Em đã qua bài này</p>}
        {todo && checked?.state === "below" && <p role="status" className="max-w-sm text-base leading-7 text-gray-900">Điểm cao nhất của em là <b>{String(checked.best ?? 0).replace(".", ",")}</b>, chưa đủ điểm qua. Em xem lại bài rồi làm lần nữa nhé.</p>}
        {todo && checked?.state === "waiting" && <p role="status" className="max-w-sm text-base leading-7 text-gray-900">Bài của em đang chờ thầy cô chấm. Có điểm là mục tiếp theo tự mở.</p>}
        {activeResource.embedUrl
          ? <Link href={isStudentViewer ? courseExamHref(activeResource.embedUrl, { classId, courseId: selectedCourse.id, resourceId: activeResource.id }) : activeResource.embedUrl} className={`inline-flex min-h-12 items-center rounded-xl px-6 text-base font-semibold ${isStudentViewer && (!todo || checked?.state === "waiting") ? "border border-gray-300 text-gray-800 hover:bg-gray-50" : "edu-btn text-white"}`}>{!isStudentViewer ? "Xem đề" : !todo || checked?.state === "waiting" ? "Mở lại đề" : checked?.state === "below" ? "Làm lại bài" : "Làm bài kiểm tra"}</Link>
          : <p className="max-w-sm text-base font-semibold text-gray-700">{resourceBlocker(selectedCourse.lessons, activeResource.id, completed) ? "Học xong mục trước để mở bài kiểm tra này." : "Bài kiểm tra này chưa mở được. Em báo thầy cô gắn lại đề nhé."}</p>}
      </div>
    ) : activeResource.embedUrl ? (
      <ResourceViewer key={activeResource.id} resource={activeResource} fillViewport place={viewerPlace} jump={jump?.resourceId === activeResource.id ? jump : null} onPlayer={reportPlayer} />
    ) : (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-white px-5 text-center text-base text-gray-700"><StateIcon icon="lock" tone="muted" size="sm" /><p>{resourceBlocker(selectedCourse.lessons, activeResource.id, completed) ? "Học xong mục trước để mở tài liệu này." : "Tài liệu này chưa mở được. Em báo thầy cô kiểm tra lại nhé."}</p></div>
    );
    const lastOne = Boolean(activeResource && stepAfterDone(selectedCourse.lessons, activeResource.id, completed) === null);
    const action = !activeResource || finish ? null : todo && remaining > 0 ? (
      <WaitButton remaining={remaining} required={mine?.required ?? 0} />
    ) : todo && isExam && checked ? null : todo ? (
      <button type="button" disabled={saving || !activeResource.embedUrl || failed} onClick={() => void completeResource(selectedCourse, activeResource)} className="edu-btn inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60 sm:px-5 short:h-10">
        {saving ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <CheckCircle2 size={17} aria-hidden="true" />}
        {saving ? "Đang lưu…" : isExam ? "Kiểm tra kết quả" : lastOne ? "Hoàn thành chương" : "Học xong, sang mục tiếp"}
      </button>
    ) : following?.kind === "next" ? <NextButton onClick={() => selectResource(following.id)} />
      : following?.kind === "missed" ? <NextButton onClick={() => selectResource(following.id)}>Học mục còn thiếu</NextButton>
      : following?.kind === "done" ? <CourseDone onClick={() => showFinish(selectedCourse)} /> : null;
    return (
      <CoursePlayer
        courseId={selectedCourse.id} courseTitle={selectedCourse.title} backHref={backHref} lessons={selectedCourse.lessons} completed={completed} locks={isStudentViewer}
        active={activeResource} prev={index > 0 ? resources[index - 1] : null} onSelect={selectResource}
        viewer={viewer} videoLayout={!finish && activeResource?.type === "video"} discussion={discussion} action={action}
        notice={notice} error={error} onDismissError={() => setError(null)}
      />
    );
  }

  const pendingExams = data.exams.filter((exam) => exam.status === "open" && !exam.submitted).length;
  const pendingAssignments = (assignments ?? []).filter((item) => item.status === "open" && !item.mySubmission).length;
  const overviewCourses: OverviewCourse[] = data.courses.map((course) => {
    const total = course.resourceCount ?? flattenCourseResources(course.lessons).length;
    const done = course.completedResourceCount ?? (data.progress[course.id] ?? []).length;
    return {
      id: course.id,
      title: course.title,
      href: teacherMode ? `/teacher/classes/${classId}/courses/${course.id}` : `/student/classes/${classId}/courses/${course.id}`,
      coverImageUrl: course.coverImageUrl,
      lessonCount: course.lessonCount ?? course.lessons.length,
      progressPercent: total ? Math.round((done / total) * 100) : 0,
    };
  });

  // Học sinh: đang học dở, chưa học, đã xong, rồi chương chưa có bài; trong mỗi nhóm giữ thứ tự Chương I, II, III…
  const rank = (course: CourseView) => {
    const total = course.resourceCount ?? 0;
    const done = course.completedResourceCount ?? 0;
    return total === 0 ? 3 : done >= total ? 2 : done > 0 ? 0 : 1;
  };
  const shownCourses = isStudentViewer ? [...data.courses].sort((a, b) => rank(a) - rank(b)) : data.courses;

  const studentCourses = shownCourses.map((course) => ({
    id: course.id, title: course.title, href: `/student/classes/${classId}/courses/${course.id}`, coverImageUrl: course.coverImageUrl,
    lessons: course.lessonCount ?? course.lessons.length, total: course.resourceCount ?? 0, done: course.completedResourceCount ?? 0,
  }));

  const editCourse = (course: CourseView) => { setError(null); setCourseDraft({ id: course.id, title: course.title, description: course.description, coverImageUrl: course.coverImageUrl, coverImageKey: course.coverImageKey, published: course.published }); };
  const createExamHref = `/admin/create-exam?classId=${encodeURIComponent(classId)}`;
  const formOpen = Boolean(courseDraft || lessonDraft || resourceDraft);
  const courseForms = canEdit && <>
    {courseDraft && <CourseForm draft={courseDraft} onChange={setCourseDraft} onSave={() => void saveCourse()} onClose={() => setCourseDraft(null)} saving={saving} error={error} uploading={uploadingCover} onCover={(file) => void uploadCourseCover(file)} />}
    {lessonDraft && <LessonForm draft={lessonDraft} onChange={setLessonDraft} onSave={() => void saveLesson()} onClose={() => setLessonDraft(null)} saving={saving} error={error} />}
    {resourceDraft && <ResourceForm draft={resourceDraft} onChange={setResourceDraft} onSave={() => void saveResource()} onClose={() => setResourceDraft(null)} saving={saving} error={error} uploading={uploadingResource} onFile={(file) => void uploadResourceFile(file)} examOptions={data.examOptions ?? []} createExamHref={createExamHref} />}
  </>;

  if (courseId) {
    if (!selectedCourse) return <p role="status" className="p-6 text-sm text-gray-600">Đang mở khóa học…</p>;
    const startResource = (lessonId: string, resource?: ClassCourseResource) => { setError(null); setResourceDraft(resourceToDraft(selectedCourse.id, lessonId, resource)); };
    return (
      <>
        <CourseEditor
          course={selectedCourse} backHref={`/teacher/classes/${classId}?tab=courses`} active={activeResource} saving={saving} error={formOpen ? null : error}
          onSelect={selectResource} onEditCourse={() => editCourse(selectedCourse)} onDeleteCourse={() => void deleteCourse(selectedCourse)}
          onLesson={(lesson) => { setError(null); setLessonDraft({ courseId: selectedCourse.id, lessonId: lesson?.id, title: lesson?.title ?? "", description: lesson?.description ?? "" }); }}
          onMoveLesson={(lesson, direction) => void lessonAction(selectedCourse.id, lesson, "move_lesson", direction)}
          onDeleteLesson={(lesson) => void lessonAction(selectedCourse.id, lesson, "delete_lesson")}
          onResource={startResource}
          onMoveResource={(lessonId, resourceId, direction) => void resourceAction(selectedCourse.id, lessonId, resourceId, "move_resource", direction)}
          onDeleteResource={(lessonId, resourceId) => void resourceAction(selectedCourse.id, lessonId, resourceId, "delete_resource")}
          viewer={!activeResource ? (
            <p className="grid min-h-64 place-items-center p-8 text-center text-sm text-gray-600 lg:h-full">Nội dung thầy cô thêm vào sẽ xem trước ở đây.</p>
          ) : activeResource.type === "exam" ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-4 bg-white px-5 py-10 text-center lg:h-full">
              <p className="max-w-sm text-base leading-7 text-gray-700">{activeResource.passScore ? <>Học sinh cần đạt từ <b>{String(activeResource.passScore).replace(".", ",")}</b> điểm để mở mục tiếp theo.</> : "Học sinh nộp bài là mở được mục tiếp theo."}</p>
              {activeResource.embedUrl && <Link href={activeResource.embedUrl} className="edu-btn inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-semibold text-white">Xem đề</Link>}
            </div>
          ) : (
            <ResourceViewer key={activeResource.id} resource={activeResource} fillViewport contained={isDesktop} />
          )}
          discussion={activeLesson && activeResource && <LessonDiscussion key={`${activeLesson.id}:${activeResource.id}`} classId={classId} courseId={selectedCourse.id} lessonId={activeLesson.id} resourceId={activeResource.id} contextLabel={activeResource.title} persistent hideHeader />}
        />
        {courseForms}
      </>
    );
  }

  const coursePanel = (
    <section aria-labelledby="course-section-title" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="course-section-title" className="font-display text-xl font-extrabold text-gray-900">Khóa học</h2>
        {canEdit && <button type="button" onClick={() => { setError(null); setCourseDraft({ title: "", description: "", coverImageUrl: "", coverImageKey: "", published: true }); }} className="edu-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"><Plus size={17} aria-hidden="true" />Tạo khóa học</button>}
      </div>
      {data.courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
          <StateIcon icon="book" />
          <p className="mt-3 font-semibold text-gray-800">Chưa có khóa học nào</p>
          <p className="mt-1 text-sm text-gray-600">{canEdit ? "Mỗi chương một khóa học, bên trong là bài học, tài liệu, video và bài kiểm tra." : "Giáo viên chưa đăng nội dung học tập."}</p>
        </div>
      ) : isStudentViewer ? (
        <StudentCourseList courses={studentCourses} />
      ) : (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {shownCourses.map((course) => (
            <li key={course.id} className="flex items-center pr-1.5">
              <Link href={`/${teacherMode ? "teacher" : "student"}/classes/${classId}/courses/${course.id}`} className="group flex min-w-0 flex-1 items-center gap-3.5 py-3 pl-4 pr-1 hover:bg-gray-50">
                <span aria-hidden="true" className="relative grid h-12 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-brand-100 bg-cover bg-center text-brand-700" style={course.coverImageUrl ? { backgroundImage: `url(${JSON.stringify(course.coverImageUrl)})` } : undefined}>{!course.coverImageUrl && <BookOpen size={20} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[15px] font-bold leading-6 text-gray-900 group-hover:text-brand-700">{course.title}</span>
                  <span className="block text-sm text-gray-600">{course.lessonCount ?? course.lessons.length} bài học · {course.resourceCount ?? 0} mục{canEdit && !course.published && <span className="font-semibold text-amber-800"> · Bản nháp</span>}</span>
                </span>
              </Link>
              {canEdit && <ActionMenu label={`Thao tác với ${course.title}`} items={[
                { label: "Sửa thông tin", icon: Pencil, onSelect: () => editCourse(course) },
                { label: "Xóa khóa học", icon: Trash2, danger: true, disabled: saving, onSelect: () => void deleteCourse(course) },
              ]} />}
            </li>
          ))}
        </ul>
      )}
      {courseForms}
    </section>
  );
  const examPanel = (
<section className="space-y-4" aria-labelledby="exam-section-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="exam-section-title" className="font-display text-xl font-extrabold text-gray-900">Bài thi</h2>
          {/* Học sinh đã có đề chia nhóm sẵn nên không cần bộ lọc. */}
          {canEdit && data.exams.length >= 6 && <div className="flex flex-wrap gap-2">
            <select aria-label="Lọc theo trạng thái" value={examFilter} onChange={(event) => setExamFilter(event.target.value as "all" | ClassExamStatus)} className="min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold outline-none focus:border-brand-500">
              <option value="all">Tất cả trạng thái</option>
              <option value="open">Đang mở</option>
              <option value="upcoming">Sắp mở</option>
              <option value="closed">Đã đóng</option>
            </select>
            <select aria-label="Sắp xếp bài thi" value={examSort} onChange={(event) => setExamSort(event.target.value as "status" | "newest" | "oldest")} className="min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold outline-none focus:border-brand-500">
              <option value="status">Theo trạng thái</option>
              <option value="newest">Mới tạo trước</option>
              <option value="oldest">Cũ tạo trước</option>
            </select>
          </div>}
          {canEdit && <Link href={createExamHref} className="edu-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"><Plus size={17} aria-hidden="true" />Tạo đề cho lớp</Link>}
        </div>

        {!canEdit && data.exams.length > 0 ? <StudentExams exams={data.exams} /> : visibleExams.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center text-sm text-gray-600">{data.exams.length > 0 ? "Không có bài thi nào trong bộ lọc này." : canEdit ? <>Lớp chưa có bài thi. Đề đã có sẵn thì vào <Link href="/admin/exam-list" className="font-semibold text-brand-700 underline">Đề của tôi</Link>, bấm Sửa rồi chọn lớp ở mục Ai được làm bài.</> : "Chưa có bài thi nào."}</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleExams.map((exam) => {
              const href = `/admin/exam/${exam.id}?classId=${encodeURIComponent(classId)}`;
              return (
                <ClassExamCard key={exam.id} exam={exam} href={href} />
              );
            })}
          </div>
        )}
      </section>
  );

  const retryAssignments = () => setAssignmentsVersion((value) => value + 1);
  const announcements = <ClassActivityHub classId={classId} teacherMode={teacherMode} section="announcements" />;
  const overviewTab = { id: "overview", label: "Tổng quan", icon: LayoutDashboard };
  const courseTab = { id: "courses", label: "Khóa học", icon: BookOpen, content: coursePanel };
  const examTab = { id: "exams", label: "Bài thi", icon: FileQuestion, badge: isStudentViewer ? pendingExams : 0, content: examPanel };
  const assignmentTab = { id: "assignments", label: "Bài tập", icon: ClipboardList, badge: isStudentViewer ? pendingAssignments : canEdit ? (assignments ?? []).reduce((sum, item) => sum + ungraded(item), 0) : 0, content: <ClassActivityHub classId={classId} teacherMode={teacherMode} section="assignments" onSubmitted={retryAssignments} /> };
  const rankingTab = { id: "rankings", label: "Xếp hạng", icon: Trophy, content: <ClassLeaderboard classId={classId} /> };

  return (
    <div className="space-y-4 sm:space-y-5">
      {showClassHeader && (
        <ClassHero seed={classId} name={data.class.name} subtitle={`Giáo viên: ${data.class.teacherName || "—"}`} description={data.class.description} back={back}>
          {!isStudentViewer && <><HeroChip>{data.courses.length} khóa học</HeroChip><HeroChip>{data.exams.length} bài thi</HeroChip></>}
          {data.class.studentNumber && <HeroChip>Số báo danh <strong className="font-mono text-sm tracking-widest">{data.class.studentNumber}</strong></HeroChip>}
        </ClassHero>
      )}

      {error && !formOpen && (
        <div className="rounded-2xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">{error}</div>
      )}

      <ClassTabs label="Nội dung lớp học" tabs={canEdit ? [
        { ...overviewTab, content: <TeacherOverview classId={classId} exams={data.exams} assignments={assignments} assignmentsFailed={assignmentsFailed} onRetryAssignments={retryAssignments} courses={overviewCourses} pendingMembers={managementBadge} announcements={announcements} /> },
        assignmentTab, examTab, courseTab,
        ...(management ? [{ id: "students", label: "Học sinh", icon: Users, badge: managementBadge, content: management }] : []),
        { id: "gradebook", label: "Sổ điểm", icon: ListChecks, content: <div className="space-y-5"><ClassGradebook classId={classId} />{gradebookExtra}</div> },
        rankingTab,
      ] : [
        { ...overviewTab, content: <ClassOverview classId={classId} exams={data.exams} assignments={assignments} assignmentsFailed={assignmentsFailed} onRetryAssignments={retryAssignments} courses={studentCourses} announcements={announcements} /> },
        courseTab, examTab, assignmentTab, rankingTab,
      ]} />
    </div>
  );
}
