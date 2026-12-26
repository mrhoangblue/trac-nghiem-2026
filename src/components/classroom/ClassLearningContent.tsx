"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useStudentMode } from "@/lib/StudentModeContext";
const LessonDiscussion = dynamic(() => import("@/components/classroom/LessonDiscussion"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
const ClassActivityHub = dynamic(() => import("@/components/classroom/ClassActivityHub"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
import ClassTabs from "@/components/classroom/ClassTabs";
const ClassGradebook = dynamic(() => import("@/components/classroom/ClassGradebook"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
const ClassLeaderboard = dynamic(() => import("@/components/classroom/ClassLeaderboard"), { loading: () => <p role="status" className="p-6 text-sm text-gray-500">Đang tải nội dung…</p> });
import { readView, writeView } from "@/lib/viewCache";
import { flattenCourseResources, trackedEmbedUrl, youtubePlaying, resourceBlocker } from "@/utils/courseProgress";
import { courseExamHref } from "@/utils/courseReturn";
import type {
  ClassCourseLesson,
  ClassCourseResource,
  ClassExamStatus,
  ClassExamSummary,
  ClassResourceSource,
  ClassResourceType,
  ClassAssignmentView,
} from "@/utils/classroomTypes";
import StateIcon from "@/components/StateIcon";
import ClassExamCard from "@/components/classroom/ClassExamCard";
import ClassOverview, { type OverviewCourse } from "@/components/classroom/ClassOverview";
import CoursePlayer, { CourseDone, NextButton } from "@/components/classroom/CoursePlayer";
import { readPlace, savePlace } from "@/lib/lessonPlace";
import StudentCourseList from "@/components/classroom/StudentCourseList";
import ClassHero, { HeroChip } from "@/components/classroom/ClassHero";
import { trackSpotlight } from "@/utils/spotlight";
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, FileQuestion, FileText, LayoutDashboard, ListChecks, Loader2, Lock, MessagesSquare, PanelLeftClose, PanelLeftOpen, Pencil, PlayCircle, Plus, Presentation, Trash2, Trophy, Users, type LucideIcon } from "lucide-react";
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
  class: { id: string; name: string; description: string; teacherName: string };
  viewerRole: "teacher" | "student";
  courses: CourseView[];
  exams: ClassExamSummary[];
  /** Chỉ giáo viên: đề của lớp để chọn làm một bước trong khóa học. */
  examOptions?: Array<{ id: string; title: string }>;
  progress: Record<string, string[]>;
}

interface CourseDraft {
  id?: string;
  title: string;
  description: string;
  coverImageUrl: string;
  coverImageKey: string;
  published: boolean;
}

interface ResourceDraft {
  courseId: string;
  lessonId: string;
  resourceId?: string;
  title: string;
  description: string;
  type: ClassResourceType;
  url: string;
  source: ClassResourceSource;
  storageKey: string;
  fileName: string;
  contentType: string;
  size: number;
  examId: string;
  passScore: string;
  /** Rỗng: dùng mặc định theo loại tài nguyên. */
  minSeconds: string;
}

interface LessonDraft {
  courseId: string;
  lessonId?: string;
  title: string;
  description: string;
}

interface Props {
  classId: string;
  teacherMode?: boolean;
  showClassHeader?: boolean;
  courseId?: string;
  management?: ReactNode;
  /** Số yêu cầu vào lớp chờ duyệt, hiện trên tab Học sinh. */
  managementBadge?: number;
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

const RESOURCE_META: Record<ClassResourceType, { label: string; icon: LucideIcon }> = {
  pdf: { label: "PDF / tài liệu", icon: FileText },
  video: { label: "Video", icon: PlayCircle },
  slides: { label: "PPTX / Slides", icon: Presentation },
  exam: { label: "Bài kiểm tra", icon: FileQuestion },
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

function ResourceViewer({ resource, fillViewport = false, contained = false, onPlayer, place }: { resource: ClassCourseResource; fillViewport?: boolean; contained?: boolean; /** Màn học bài: chiếm trọn khung, nhớ trang PDF. */ place?: { initialPage: number; onPage: (page: number) => void; onFailed: (failed: boolean) => void }; onPlayer?: (resourceId: string, state: PlayerState) => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const trackedUrl = resource.type === "video" && onPlayer ? trackedEmbedUrl(resource.embedUrl, window.location.origin) : null;
  const resourceId = resource.id;
  useEffect(() => {
    if (!trackedUrl || !onPlayer) return;
    let answered = false;
    const receive = (event: MessageEvent) => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow || event.origin !== new URL(trackedUrl).origin) return;
      answered = true;
      const playing = youtubePlaying(event.data);
      if (playing !== null) onPlayer(resourceId, playing ? "playing" : "paused");
    };
    window.addEventListener("message", receive);
    // Trình phát chỉ báo trạng thái sau khi được "bắt tay"; gọi lại tới khi nó trả lời.
    const hello = window.setInterval(() => {
      if (answered) return window.clearInterval(hello);
      frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: resourceId, channel: "widget" }), new URL(trackedUrl).origin);
    }, 500);
    const giveUp = window.setTimeout(() => { if (!answered) onPlayer(resourceId, "untracked"); }, PLAYER_REPLY_MS);
    return () => { window.removeEventListener("message", receive); window.clearInterval(hello); window.clearTimeout(giveUp); };
  }, [onPlayer, resourceId, trackedUrl]);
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
    return <PdfViewer url={resource.embedUrl} title={resource.title} contained={Boolean(place) || (fillViewport && contained)} floating={Boolean(place)} {...place} />;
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
    source: resource?.source ?? (resource?.storageKey ? "upload" : "link"),
    storageKey: resource?.storageKey ?? "",
    fileName: resource?.fileName ?? "",
    contentType: resource?.contentType ?? "",
    size: resource?.size ?? 0,
    examId: resource?.examId ?? "",
    passScore: resource?.passScore !== undefined ? String(resource.passScore) : "5",
    minSeconds: resource?.minSeconds !== undefined ? String(resource.minSeconds) : "",
  };
}

/** Mô tả chép lại tên thì không cần hiện lần nữa. */
const sameText = (a: string, b: string) => a.trim().replace(/[.\s]+$/, "").toLocaleLowerCase("vi") === b.trim().replace(/[.\s]+$/, "").toLocaleLowerCase("vi");

export default function ClassLearningContent({
  classId,
  teacherMode = false,
  showClassHeader = false,
  courseId,
  management,
  managementBadge = 0,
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
  const [curriculumOpen, setCurriculumOpen] = useState(true);
  const [mobileListOpen, setMobileListOpen] = useState(false);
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
    if (user && courseId) savePlace(user.uid, courseId, { resourceId });
    setMobileListOpen(false);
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

  const saveCourse = async (event: React.FormEvent) => {
    event.preventDefault();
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

  const saveResource = async (event: React.FormEvent) => {
    event.preventDefault();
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

  const saveLesson = async (event: React.FormEvent) => {
    event.preventDefault();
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

  const completeResource = async (course: CourseView, resource: ClassCourseResource) => {
    if (!user) return;
    if (previewAsStudent) {
      const resources = flattenCourseResources(course.lessons);
      const currentIndex = resources.findIndex((item) => item.id === resource.id);
      setData((previous) => previous && {
        ...previous,
        progress: { ...previous.progress, [course.id]: [...new Set([...(previous.progress[course.id] ?? []), resource.id])] },
      });
      setActiveResourceId(resources[currentIndex + 1]?.id ?? resource.id);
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

      const resources = flattenCourseResources(course.lessons);
      const currentIndex = resources.findIndex((item) => item.id === resource.id);
      await loadContent();
      const nextId = resources[currentIndex + 1]?.id ?? resource.id;
      setPicked(true);
      setActiveResourceId(nextId);
      savePlace(user.uid, course.id, { resourceId: nextId });
    } catch (progressError) {
      setError(progressError instanceof Error ? progressError.message : "Không thể lưu tiến độ.");
    } finally {
      setSaving(false);
    }
  };

  // Mục đang khóa mà em vừa bấm: hiện trọn lý do thay vì không phản hồi.
  const [lockedAsk, setLockedAsk] = useState<string | null>(null);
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
  const activeLesson = useMemo(
    () => selectedCourse?.lessons.find((lesson) =>
      lesson.resources.some((resource) => resource.id === activeResourceId),
    ) ?? null,
    [activeResourceId, selectedCourse],
  );

  // Tài liệu chưa mở được thì không tính giờ học.
  const [failedResourceId, setFailedResourceId] = useState<string | null>(null);
  const viewerPlace = useMemo(() => {
    if (!user || !courseId || !activeResourceId) return undefined;
    return {
      initialPage: readPlace(user.uid, courseId).pages?.[activeResourceId] ?? 1,
      onPage: (number: number) => savePlace(user.uid, courseId, { page: { resourceId: activeResourceId, number } }),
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
  const [player, setPlayer] = useState<{ resourceId: string; state: PlayerState } | null>(null);
  const reportPlayer = useCallback((resourceId: string, state: PlayerState) => {
    setPlayer((current) => current?.resourceId === resourceId && current.state === state ? current : { resourceId, state });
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

  if (loading) {
    return (
      <div role="status" aria-label="Đang tải lớp học" className="space-y-5 motion-safe:animate-pulse">
        <div className="h-40 rounded-3xl bg-gradient-to-br from-indigo-100 to-violet-100" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-[4.25rem] rounded-2xl bg-gray-100" />)}</div>
        <div className="h-64 rounded-3xl bg-gray-100" />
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
    if (!selectedCourse) return <CoursePlayer courseTitle="Khóa học" backHref={backHref} lessons={[]} completed={new Set()} locks={false} active={null} prev={null} onSelect={selectResource} videoLayout={false} discussion={null} action={null} notice={null} error={error} onDismissError={() => setError(null)} viewer={<p className="p-8 text-center text-base text-gray-700">Chưa có nội dung.</p>} />;
    const resources = flattenCourseResources(selectedCourse.lessons);
    const completed = new Set(data.progress[selectedCourse.id] ?? []);
    const index = resources.findIndex((resource) => resource.id === activeResource?.id);
    const next = index >= 0 ? resources[index + 1] ?? null : null;
    const nextOpen = next !== null && (!isStudentViewer || resourceBlocker(selectedCourse.lessons, next.id, completed) === null);
    const isExam = activeResource?.type === "exam";
    const todo = Boolean(isStudentViewer && activeResource && !completed.has(activeResource.id));
    const mine = watch && watch.resourceId === activeResource?.id ? watch : null;
    const confirmed = mine ? Math.max(0, mine.required - mine.seconds) : 0;
    // Đếm lùi trên máy; giây cuối giữ lại tới khi máy chủ xác nhận đủ giờ.
    const ticking = heartbeatActive && !waitingForPlay && mine ? Math.floor(Math.max(0, clock - mine.at) / 1000) : 0;
    const remaining = isExam || previewAsStudent || confirmed === 0 ? 0 : Math.max(1, Math.ceil(confirmed) - ticking);
    const failed = failedResourceId === activeResource?.id;
    const notice = !todo ? null
      : isExam ? "Nộp bài xong, quay lại đây bấm Kiểm tra kết quả."
      : remaining > 0 && waitingForPlay ? "Bấm phát video để bắt đầu tính giờ." : null;
    const discussion = activeLesson && activeResource && (
      <LessonDiscussion key={`${activeLesson.id}:${activeResource.id}`} classId={classId} courseId={selectedCourse.id} lessonId={activeLesson.id} resourceId={activeResource.id} contextLabel={activeResource.title} persistent hideHeader />
    );
    const viewer = !activeResource ? (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-white p-8 text-center text-base text-gray-700"><StateIcon icon="book" tone="muted" size="sm" />{resources.length ? "Chọn một mục trong Mục lục để bắt đầu." : "Thầy cô chưa thêm nội dung cho khóa học này."}</div>
    ) : isExam ? (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 bg-white px-5 py-8 text-center">
        <StateIcon icon="book" size="sm" />
        <div>
          <p className="font-display text-xl font-extrabold text-gray-900">{activeResource.title}</p>
          <p className="mt-1 text-base leading-7 text-gray-700">{activeResource.passScore ? <>Đạt từ <b>{String(activeResource.passScore).replace(".", ",")}</b> điểm để mở mục tiếp theo.</> : "Nộp bài là mở được mục tiếp theo."}</p>
        </div>
        {activeResource.embedUrl
          ? <Link href={isStudentViewer ? courseExamHref(activeResource.embedUrl, { classId, courseId: selectedCourse.id, resourceId: activeResource.id }) : activeResource.embedUrl} className="edu-btn inline-flex min-h-12 items-center rounded-xl px-6 text-base font-semibold text-white">{isStudentViewer ? "Làm bài kiểm tra" : "Xem đề"}</Link>
          : <p className="max-w-sm text-base font-semibold text-gray-700">{resourceBlocker(selectedCourse.lessons, activeResource.id, completed) ? "Học xong mục trước để mở bài kiểm tra này." : "Bài kiểm tra này chưa mở được. Em báo thầy cô gắn lại đề nhé."}</p>}
      </div>
    ) : activeResource.embedUrl ? (
      <ResourceViewer key={activeResource.id} resource={activeResource} fillViewport place={viewerPlace} onPlayer={heartbeatActive ? reportPlayer : undefined} />
    ) : (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-white px-5 text-center text-base text-gray-700"><StateIcon icon="lock" tone="muted" size="sm" /><p>{resourceBlocker(selectedCourse.lessons, activeResource.id, completed) ? "Học xong mục trước để mở tài liệu này." : "Tài liệu này chưa mở được. Em báo thầy cô kiểm tra lại nhé."}</p></div>
    );
    const action = !activeResource ? null : todo ? (
      <button type="button" disabled={saving || !activeResource.embedUrl || remaining > 0 || failed} onClick={() => void completeResource(selectedCourse, activeResource)} className="edu-btn inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold tabular-nums text-white disabled:opacity-60 sm:px-5 short:h-10">
        {saving ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <CheckCircle2 size={17} aria-hidden="true" />}
        {saving ? "Đang lưu…" : remaining > 0 ? `Học tiếp sau ${remaining} giây` : isExam ? "Kiểm tra kết quả" : next ? "Học xong, sang mục tiếp" : "Hoàn thành khóa học"}
      </button>
    ) : next ? <NextButton disabled={!nextOpen} onClick={() => selectResource(next.id)} /> : isStudentViewer ? <CourseDone /> : null;
    return (
      <CoursePlayer
        courseTitle={selectedCourse.title} backHref={backHref} lessons={selectedCourse.lessons} completed={completed} locks={isStudentViewer}
        active={activeResource} prev={index > 0 ? resources[index - 1] : null} onSelect={selectResource}
        viewer={viewer} videoLayout={activeResource?.type === "video"} discussion={discussion} action={action}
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

  const coursePanel = (
<section className="space-y-4" aria-labelledby="course-section-title">
        {!courseId && <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">Tài liệu học tập</p>
            <h2 id="course-section-title" className="mt-1 text-2xl font-extrabold text-gray-900">Khóa học trong lớp</h2>
            <p className="mt-1 text-sm text-gray-500">{isStudentViewer ? "Em học chương nào trước cũng được. Tiến độ được lưu tự động." : "Có thể tổ chức theo chương, chủ đề hoặc bất kỳ lộ trình nào phù hợp."}</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCourseDraft({ title: "", description: "", coverImageUrl: "", coverImageKey: "", published: true })}
              className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
            >
              + Tạo khóa học
            </button>
          )}
        </div>}

        {courseDraft && (
          <form onSubmit={saveCourse} className="space-y-4 rounded-3xl border-2 border-brand-200 bg-brand-50/50 p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-extrabold text-brand-900">{courseDraft.id ? "Chỉnh sửa khóa học" : "Khóa học mới"}</h3>
              <button type="button" onClick={() => setCourseDraft(null)} className="text-sm font-bold text-gray-500">Đóng</button>
            </div>
            <label className="block text-sm font-bold text-gray-700">
              Tên khóa học
              <input
                value={courseDraft.title}
                onChange={(event) => setCourseDraft({ ...courseDraft, title: event.target.value })}
                maxLength={120}
                required
                placeholder="Ví dụ: Chương 1 – Hàm số"
                className="mt-1.5 w-full rounded-xl border-2 border-gray-200 bg-white px-4 py-3 font-normal outline-none focus:border-brand-500"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              Ảnh minh họa khóa học
              <span className={`mt-1.5 block cursor-pointer rounded-2xl border-2 border-dashed p-4 text-center transition ${uploadingCover ? "border-gray-200 bg-gray-50 text-gray-400" : "border-brand-200 bg-white text-brand-700 hover:border-brand-400"}`}>
                {uploadingCover ? "Đang tải ảnh lên R2…" : "Tải ảnh từ máy lên Cloudflare R2"}
                <span className="mt-1 block text-xs font-normal text-gray-500">PNG, JPG hoặc WebP · tối đa 8 MB</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  disabled={uploadingCover}
                  className="sr-only"
                  onChange={(event) => {
                    void uploadCourseCover(event.target.files?.[0] ?? null);
                    event.target.value = "";
                  }}
                />
              </span>
              <span className="my-3 flex items-center gap-3 text-xs font-normal text-gray-400 before:h-px before:flex-1 before:bg-gray-200 after:h-px after:flex-1 after:bg-gray-200">hoặc dán liên kết ảnh</span>
              <input
                type="url"
                value={courseDraft.coverImageUrl}
                onChange={(event) => setCourseDraft({ ...courseDraft, coverImageUrl: event.target.value, coverImageKey: "" })}
                maxLength={2000}
                placeholder="https://.../anh-khoa-hoc.jpg"
                className="mt-1.5 w-full rounded-xl border-2 border-gray-200 bg-white px-4 py-3 font-normal outline-none focus:border-brand-500"
              />
              <span className="mt-1.5 block text-xs font-normal text-gray-400">{courseDraft.coverImageKey ? "Ảnh đã được lưu trong bucket lms." : "Dán liên kết ảnh công khai. Để trống, hệ thống dùng ảnh nền mặc định."}</span>
              {/^https?:\/\//i.test(courseDraft.coverImageUrl) && (
                <span className="mt-3 block h-36 rounded-2xl bg-brand-100 bg-cover bg-center" style={{ backgroundImage: `url(${JSON.stringify(courseDraft.coverImageUrl)})` }} role="img" aria-label="Xem trước ảnh minh họa" />
              )}
            </label>
            <label className="block text-sm font-bold text-gray-700">
              Mô tả
              <textarea
                value={courseDraft.description}
                onChange={(event) => setCourseDraft({ ...courseDraft, description: event.target.value })}
                maxLength={1000}
                rows={3}
                className="mt-1.5 w-full resize-none rounded-xl border-2 border-gray-200 bg-white px-4 py-3 font-normal outline-none focus:border-brand-500"
              />
            </label>
            <label className="flex items-center gap-3 text-sm font-semibold text-gray-700">
              <input
                type="checkbox"
                checked={courseDraft.published}
                onChange={(event) => setCourseDraft({ ...courseDraft, published: event.target.checked })}
                className="h-4 w-4 accent-brand-600"
              />
              Xuất bản để học sinh nhìn thấy
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCourseDraft(null)} className="rounded-xl px-4 py-2.5 text-sm font-bold text-gray-600 hover:bg-white">Hủy</button>
              <button disabled={saving} className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu khóa học"}</button>
            </div>
          </form>
        )}

        {!courseId && (data.courses.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
            <StateIcon icon="book" />
            <p className="mt-3 font-bold text-gray-700">Chưa có khóa học nào</p>
            <p className="mt-1 text-sm text-gray-400">{canEdit ? "Hãy tạo khóa học đầu tiên và thêm tài liệu cho học sinh." : "Giáo viên chưa xuất bản nội dung học tập."}</p>
          </div>
        ) : isStudentViewer ? (
          <StudentCourseList courses={shownCourses.map((course) => ({
            id: course.id, title: course.title, href: `/student/classes/${classId}/courses/${course.id}`, coverImageUrl: course.coverImageUrl,
            lessons: course.lessonCount ?? course.lessons.length, total: course.resourceCount ?? 0, done: course.completedResourceCount ?? 0,
          }))} />
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {shownCourses.map((course) => {
                const resourceCount = course.resourceCount ?? flattenCourseResources(course.lessons).length;
                const courseHref = teacherMode
                  ? `/teacher/classes/${classId}/courses/${course.id}`
                  : `/student/classes/${classId}/courses/${course.id}`;
                return (
                  <article key={course.id} onPointerMove={trackSpotlight} className={`edu-card group flex flex-col overflow-hidden rounded-3xl ${selectedCourseId === course.id ? "ring-2 ring-brand-300" : ""}`}>
                    <div className={`relative aspect-[16/9] shrink-0 overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500`}>
                      {course.coverImageUrl ? (
                        <div aria-hidden="true" className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-105" style={{ backgroundImage: `url(${JSON.stringify(course.coverImageUrl)})` }} />
                      ) : (
                        <>
                          <div aria-hidden="true" className="edu-dots absolute inset-0 opacity-50 mix-blend-overlay" />
                          <div aria-hidden="true" className="absolute -left-10 -top-12 h-40 w-40 rounded-full bg-white/15 blur-2xl" />
                          <BookOpen aria-hidden="true" size={110} strokeWidth={1.1} className="absolute -bottom-4 -right-3 text-white/20 transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110" />
                          <p aria-hidden="true" className="absolute bottom-4 left-5 right-24 line-clamp-2 font-display text-xl font-extrabold leading-tight text-white drop-shadow-sm">{course.title}</p>
                        </>
                      )}
                      {canEdit && (
                        <span className={`absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-white shadow-sm ring-1 ring-white/30 backdrop-blur-md ${course.published ? "bg-emerald-600/85" : "bg-gray-900/60"}`}>
                          {course.published ? <CheckCircle2 size={12} aria-hidden="true" /> : <Pencil size={11} aria-hidden="true" />}{course.published ? "Đã xuất bản" : "Bản nháp"}
                        </span>
                      )}
                    </div>
                    <div className="relative z-[3] flex flex-1 flex-col p-5">
                      <h3 className="line-clamp-2 font-display text-lg font-bold leading-7 text-gray-900 transition-colors group-hover:text-brand-700">{course.title}</h3>
                      {course.description && <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-gray-500">{course.description}</p>}
                      <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-gray-600">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50/70 px-2.5 py-1.5"><ListChecks size={14} aria-hidden="true" className="text-brand-600" />{course.lessonCount ?? course.lessons.length} bài học</span>
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50/70 px-2.5 py-1.5"><FileText size={14} aria-hidden="true" className="text-brand-600" />{resourceCount} tài liệu</span>
                      </div>
                      <div className="mt-auto flex items-center gap-2 pt-5">
                        <Link href={courseHref} className="edu-btn inline-flex min-h-11 flex-1 items-center justify-between gap-2 rounded-xl px-4 text-sm font-semibold text-white">
                          {canEdit ? "Quản lý nội dung" : "Xem nội dung"}
                          <ChevronRight size={17} aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-0.5" />
                        </Link>
                        {canEdit && (
                          <button type="button" aria-label={`Sửa thông tin khóa học ${course.title}`} title="Sửa thông tin" onClick={() => setCourseDraft({ id: course.id, title: course.title, description: course.description, coverImageUrl: course.coverImageUrl, coverImageKey: course.coverImageKey, published: course.published })} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 transition hover:border-brand-300 hover:text-brand-700">
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ))}

        {selectedCourse && (() => {
              const resources = flattenCourseResources(selectedCourse.lessons);
              const completedIds = new Set(data.progress[selectedCourse.id] ?? []);
              const completedCount = resources.filter((resource) => completedIds.has(resource.id)).length;
              const progressPercent = resources.length ? Math.round((completedCount / resources.length) * 100) : 0;
              const activeIndex = resources.findIndex((resource) => resource.id === activeResource?.id);
              const activeCompleted = activeResource ? completedIds.has(activeResource.id) : false;
              const prevResource = activeIndex > 0 ? resources[activeIndex - 1] : null;
              const nextResource = activeIndex >= 0 ? resources[activeIndex + 1] ?? null : null;
              const nextUnlocked = nextResource !== null && (!isStudentViewer || resourceBlocker(selectedCourse.lessons, nextResource.id, completedIds) === null);
              const showCurriculumDesktop = !courseId || curriculumOpen;
              const backHref = teacherMode ? `/teacher/classes/${classId}` : `/student/classes/${classId}`;
              const ActiveIcon = activeResource ? RESOURCE_META[activeResource.type].icon : FileText;
              const iconButton = "flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-white hover:text-gray-900 disabled:pointer-events-none disabled:opacity-30";

              const curriculum = (
                <div className="space-y-3">
                  {canEdit && (
                    <button type="button" onClick={() => setLessonDraft({ courseId: selectedCourse.id, title: "", description: "" })} className="edu-btn inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white">
                      <Plus size={16} aria-hidden="true" />Thêm bài học
                    </button>
                  )}
                  {selectedCourse.lessons.map((lesson, lessonIndex) => {
                    const lessonDone = lesson.resources.filter((resource) => completedIds.has(resource.id)).length;
                    const lessonComplete = lesson.resources.length > 0 && lessonDone === lesson.resources.length;
                    return (
                      <section key={lesson.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
                        <div className="flex items-start gap-3 bg-gray-50/80 px-3.5 py-3">
                          <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-xs font-bold ${lessonComplete ? "bg-emerald-100 text-emerald-700" : "bg-brand-100 text-brand-700"}`}>{lessonComplete ? <Check size={14} aria-hidden="true" /> : lessonIndex + 1}</span>
                          <div className="min-w-0 flex-1">
                            <h5 className="text-sm font-bold leading-5 text-gray-900">{lesson.title}</h5>
                            {lesson.description && <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-gray-500">{lesson.description}</p>}
                          </div>
                          {isStudentViewer && lesson.resources.length > 0 && <span className={`shrink-0 rounded-full px-2 py-0.5 font-display text-[11px] font-bold tabular-nums ${lessonComplete ? "bg-emerald-100 text-emerald-700" : "bg-white text-gray-500 ring-1 ring-gray-200"}`}>{lessonDone}/{lesson.resources.length}</span>}
                        </div>
                        {canEdit && (
                          <div className="flex items-center gap-0.5 border-t border-gray-100 bg-gray-50/80 px-2.5 py-1">
                            <button type="button" aria-label="Đưa bài học lên" title="Đưa lên" disabled={saving || lessonIndex === 0} onClick={() => void lessonAction(selectedCourse.id, lesson, "move_lesson", "up")} className={iconButton}><ArrowUp size={15} aria-hidden="true" /></button>
                            <button type="button" aria-label="Đưa bài học xuống" title="Đưa xuống" disabled={saving || lessonIndex === selectedCourse.lessons.length - 1} onClick={() => void lessonAction(selectedCourse.id, lesson, "move_lesson", "down")} className={iconButton}><ArrowDown size={15} aria-hidden="true" /></button>
                            <button type="button" aria-label="Sửa bài học" title="Sửa bài học" onClick={() => setLessonDraft({ courseId: selectedCourse.id, lessonId: lesson.id, title: lesson.title, description: lesson.description ?? "" })} className={iconButton}><Pencil size={14} aria-hidden="true" /></button>
                            <button type="button" aria-label="Xóa bài học" title="Xóa bài học" onClick={() => void lessonAction(selectedCourse.id, lesson, "delete_lesson")} className={`${iconButton} hover:!text-danger-600`}><Trash2 size={14} aria-hidden="true" /></button>
                          </div>
                        )}
                        <ol className="divide-y divide-gray-100">
                          {lesson.resources.map((resource, resourceIndex) => {
                            const globalIndex = resources.findIndex((item) => item.id === resource.id);
                            const completed = completedIds.has(resource.id);
                            const before = isStudentViewer ? resourceBlocker(selectedCourse.lessons, resource.id, completedIds) : null;
                            const locked = Boolean(before);
                            const askedLocked = locked && lockedAsk === resource.id;
                            const hint = before?.type === "exam" && before.passScore
                              ? `Mở khi đạt ${String(before.passScore).replace(".", ",")} điểm: ${before.title}`
                              : `Học xong “${before?.title ?? ""}” để mở`;
                            const active = activeResourceId === resource.id;
                            const Icon = completed ? Check : locked ? Lock : RESOURCE_META[resource.type].icon;
                            return (
                              <li key={resource.id} data-resource={resource.id} className={`group relative transition-colors ${active ? "bg-gradient-to-r from-brand-50 to-violet-50/40" : locked ? "" : "hover:bg-gray-50"}`}>
                                {active && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-gradient-to-b from-indigo-500 to-violet-500" />}
                                <button
                                  type="button"
                                  aria-disabled={locked || undefined}
                                  aria-current={active ? "step" : undefined}
                                  title={locked ? hint : undefined}
                                  onClick={() => { setLockedAsk(locked ? resource.id : null); if (!locked) selectResource(resource.id); }}
                                  className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left"
                                >
                                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${completed ? "bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-sm shadow-emerald-500/30" : locked ? "bg-gray-100 text-gray-400" : active ? "bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-500/30" : "bg-brand-50 text-brand-600 ring-1 ring-brand-100"}`}><Icon size={15} aria-hidden="true" /></span>
                                  <span className="min-w-0 flex-1">
                                    <span className={`line-clamp-2 text-sm leading-5 ${active ? "font-bold text-brand-900" : locked ? "font-medium text-gray-500" : "font-semibold text-gray-800"}`}>{resource.title}</span>
                                    <span role={askedLocked ? "status" : undefined} className={`mt-0.5 block text-xs ${askedLocked ? "font-semibold text-amber-800" : "truncate text-gray-500"}`}>
                                      {locked ? hint : `${globalIndex + 1}/${resources.length} · ${RESOURCE_META[resource.type].label}${canEdit ? ` · ${resource.source === "upload" || resource.storageKey ? "R2" : "Liên kết"}` : ""}`}
                                    </span>
                                  </span>
                                </button>
                                {canEdit && (
                                  <div className="-mt-1 flex items-center gap-0.5 pb-1.5 pl-[3.6rem] pr-3">
                                    <button type="button" aria-label="Đưa nội dung lên" title="Đưa lên" disabled={saving || resourceIndex === 0} onClick={() => void resourceAction(selectedCourse.id, lesson.id, resource.id, "move_resource", "up")} className={iconButton}><ArrowUp size={14} aria-hidden="true" /></button>
                                    <button type="button" aria-label="Đưa nội dung xuống" title="Đưa xuống" disabled={saving || resourceIndex === lesson.resources.length - 1} onClick={() => void resourceAction(selectedCourse.id, lesson.id, resource.id, "move_resource", "down")} className={iconButton}><ArrowDown size={14} aria-hidden="true" /></button>
                                    <button type="button" aria-label="Sửa nội dung" title="Sửa nội dung" onClick={() => setResourceDraft(resourceToDraft(selectedCourse.id, lesson.id, resource))} className={iconButton}><Pencil size={13} aria-hidden="true" /></button>
                                    <button type="button" aria-label="Xóa nội dung" title="Xóa nội dung" onClick={() => void resourceAction(selectedCourse.id, lesson.id, resource.id, "delete_resource")} className={`${iconButton} hover:!text-danger-600`}><Trash2 size={13} aria-hidden="true" /></button>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                        {lesson.resources.length === 0 && <p className="px-4 py-3 text-xs text-gray-400">Bài học chưa có nội dung.</p>}
                        {canEdit && (
                          <button type="button" onClick={() => setResourceDraft(resourceToDraft(selectedCourse.id, lesson.id))} className="flex min-h-10 w-full items-center justify-center gap-1.5 border-t border-dashed border-gray-200 text-xs font-semibold text-brand-700 transition hover:bg-brand-50">
                            <Plus size={14} aria-hidden="true" />Thêm nội dung
                          </button>
                        )}
                      </section>
                    );
                  })}
                  {selectedCourse.lessons.length === 0 && <div className="rounded-2xl border border-dashed border-gray-300 py-10 text-center text-sm text-gray-400">Khóa học chưa có bài học.</div>}
                </div>
              );

              return (
                <>
                <div className={`${courseId ? "lg:flex lg:h-[calc(100dvh-6.5rem)] lg:min-h-[620px] lg:flex-col" : "mt-8"} space-y-3 lg:space-y-4`}>
                  <header className="relative shrink-0 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#1E1B4B_0%,#3730A3_55%,#6D28D9_100%)] px-3 py-2.5 text-white shadow-[var(--shadow-soft)] sm:px-4">
                    <div aria-hidden="true" className="edu-dots pointer-events-none absolute inset-0 opacity-40 mix-blend-overlay" />
                    <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-60 w-60 rounded-full bg-fuchsia-400/25 blur-3xl" />
                    <div className="relative flex flex-wrap items-center gap-x-5 gap-y-3">
                      {courseId && (
                        <Link href={backHref} aria-label="Quay lại lớp học" title="Quay lại lớp học" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 transition hover:bg-white/20">
                          <ArrowLeft size={18} aria-hidden="true" />
                        </Link>
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 font-display text-base font-extrabold leading-6 tracking-tight sm:line-clamp-1 sm:text-lg" title={selectedCourse.title}>{selectedCourse.title}</h3>
                      </div>
                      {isStudentViewer && (
                        <div className="order-last flex w-full items-center gap-3 sm:order-none sm:w-64">
                          <div className="min-w-0 flex-1">
                            <div className="mb-1.5 flex justify-between text-xs font-semibold text-indigo-100"><span>{completedCount}/{resources.length} đã học</span><span className="font-display tabular-nums">{progressPercent}%</span></div>
                            <div className="h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-teal-300 shadow-[0_0_12px_rgb(110_231_183/.6)] transition-all duration-700" style={{ width: `${progressPercent}%` }} /></div>
                          </div>
                        </div>
                      )}
                      {canEdit && (
                        <div className="ml-auto flex gap-2 sm:ml-0">
                          <button type="button" onClick={() => setCourseDraft({ id: selectedCourse.id, title: selectedCourse.title, description: selectedCourse.description, coverImageUrl: selectedCourse.coverImageUrl, coverImageKey: selectedCourse.coverImageKey, published: selectedCourse.published })} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/15 px-3.5 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/25"><Pencil size={15} aria-hidden="true" />Sửa khóa học</button>
                          <button type="button" disabled={saving} onClick={() => void deleteCourse(selectedCourse)} aria-label="Xóa khóa học" title="Xóa khóa học" className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/80 transition hover:bg-rose-500"><Trash2 size={16} aria-hidden="true" /></button>
                        </div>
                      )}
                    </div>
                  </header>

                  <div className={`gap-4 lg:grid lg:min-h-0 lg:flex-1 ${showCurriculumDesktop ? "lg:grid-cols-[20rem_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)]"}`}>
                    {/* Mobile: danh sách thu gọn để tài liệu luôn ở trên cùng */}
                    <div className="mb-3 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[var(--shadow-soft)] lg:hidden">
                      <button type="button" aria-expanded={mobileListOpen} onClick={() => setMobileListOpen((open) => !open)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><ListChecks size={18} aria-hidden="true" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold text-gray-500">Nội dung khóa học · {activeIndex + 1}/{resources.length}</span>
                          <span className="block truncate text-sm font-bold text-gray-900">{activeResource?.title ?? "Chọn nội dung để học"}</span>
                        </span>
                        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-gray-400 transition-transform ${mobileListOpen ? "rotate-180" : ""}`} />
                      </button>
                      {mobileListOpen && <div className="max-h-[65dvh] overflow-y-auto overscroll-contain border-t border-gray-100 bg-gray-50/60 p-3">{curriculum}</div>}
                    </div>

                    {showCurriculumDesktop && (
                      <aside aria-label="Nội dung khóa học" className="hidden min-h-0 flex-col overflow-hidden rounded-3xl border border-gray-200 bg-white/80 shadow-[var(--shadow-soft)] backdrop-blur lg:flex">
                        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
                          <h4 className="font-display text-sm font-bold text-gray-900">Nội dung khóa học</h4>
                          {courseId && <button type="button" onClick={() => setCurriculumOpen(false)} aria-label="Thu gọn danh sách" title="Thu gọn danh sách" className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100"><PanelLeftClose size={16} aria-hidden="true" /></button>}
                        </div>
                        <div ref={curriculumScrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{curriculum}</div>
                      </aside>
                    )}

                    {activeResource ? (
                      <section id="course-viewer" aria-label={activeResource.title} className="scroll-mt-20 rounded-3xl border border-gray-200 bg-white shadow-[var(--shadow-soft)] lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden">
                        <div className="flex shrink-0 items-center gap-3 px-4 py-2.5 sm:px-5">
                          {courseId && !curriculumOpen && (
                            <button type="button" onClick={() => setCurriculumOpen(true)} aria-label="Mở danh sách nội dung" title="Mở danh sách nội dung" className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 transition hover:bg-gray-200 lg:flex"><PanelLeftOpen size={17} aria-hidden="true" /></button>
                          )}
                          <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/25 sm:flex"><ActiveIcon size={18} aria-hidden="true" /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-gray-500">{activeLesson?.title ?? "Nội dung"} · {activeIndex + 1}/{resources.length}</p>
                            <h4 className="line-clamp-2 font-display text-base font-bold leading-6 text-gray-900 sm:text-lg">{activeResource.title}</h4>
                          </div>
                          {activeCompleted && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200"><Check size={13} aria-hidden="true" /><span className="hidden sm:inline">Đã hoàn thành</span></span>}
                        </div>
                        {activeResource.description && !sameText(activeResource.description, activeResource.title) && <p className="-mt-1 shrink-0 px-4 pb-3 text-sm leading-6 text-gray-500 sm:px-5">{activeResource.description}</p>}

                        <div className="border-y border-gray-200 bg-gray-100 lg:min-h-0 lg:flex-1 lg:overflow-hidden">
                          {activeResource.type === "exam" ? (
                            <div className="flex flex-col items-center justify-center gap-4 bg-white px-5 py-14 text-center">
                              <StateIcon icon="book" size="sm" />
                              <div>
                                <p className="font-display text-lg font-extrabold text-gray-900">Bài kiểm tra trong khóa học</p>
                                <p className="mt-1 text-sm leading-6 text-gray-600">{activeResource.passScore ? <>Cần đạt từ <b>{String(activeResource.passScore).replace(".", ",")}</b> điểm để mở nội dung tiếp theo.</> : "Nộp bài là mở được nội dung tiếp theo."}</p>
                                {isStudentViewer && !activeCompleted && <p className="mt-1 text-sm leading-6 text-gray-600">Nộp bài xong, quay lại đây và bấm <b>Kiểm tra kết quả</b>.</p>}
                              </div>
                              {activeResource.embedUrl ? (
                                <Link href={isStudentViewer ? courseExamHref(activeResource.embedUrl, { classId, courseId: selectedCourse.id, resourceId: activeResource.id }) : activeResource.embedUrl} className="edu-btn inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white">{isStudentViewer ? "Làm bài kiểm tra" : "Xem đề"}</Link>
                              ) : (
                                <p className="text-sm font-semibold text-gray-500">Hoàn thành nội dung trước để mở bài kiểm tra này.</p>
                              )}
                            </div>
                          ) : activeResource.embedUrl ? (
                            <ResourceViewer key={activeResource.id} resource={activeResource} fillViewport={Boolean(courseId)} contained={isDesktop} onPlayer={heartbeatActive ? reportPlayer : undefined} />
                          ) : (
                            <div className="flex h-64 flex-col items-center justify-center gap-3 px-5 text-center text-gray-500"><StateIcon icon="lock" tone="muted" size="sm" /><p className="text-sm font-semibold">Hoàn thành nội dung trước để mở tài liệu này.</p></div>
                          )}
                        </div>

                        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex shrink-0 flex-wrap items-center gap-2 rounded-b-3xl border-t border-gray-100 bg-white/95 px-3 py-2.5 backdrop-blur-md sm:px-5 md:bottom-0 lg:static lg:border-t-0">
                          <button type="button" disabled={!prevResource} onClick={() => prevResource && selectResource(prevResource.id)} aria-label="Nội dung trước" className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40">
                            <ChevronLeft size={18} aria-hidden="true" /><span className="hidden sm:inline">Trước</span>
                          </button>
                          <span className="flex-1" />
                          {isStudentViewer && !activeCompleted ? (
                            (() => {
                              const isExamStep = activeResource.type === "exam";
                              const mine = watch?.resourceId === activeResource.id ? watch : null;
                              const remaining = !isExamStep && !previewAsStudent && mine ? Math.max(0, mine.required - mine.seconds) : 0;
                              return (
                                <>
                                  {remaining > 0 && <span role="status" className="order-first basis-full text-center text-xs font-semibold text-gray-600 sm:order-none sm:basis-auto">{waitingForPlay ? `Bấm phát video để tính giờ, còn ${remaining} giây` : `Xem thêm ${remaining} giây để hoàn thành`}</span>}
                                  <button type="button" disabled={saving || !activeResource.embedUrl || remaining > 0} onClick={() => void completeResource(selectedCourse, activeResource).then(revealViewer)} className="edu-btn inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60 sm:px-5">
                                    {saving ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <CheckCircle2 size={17} aria-hidden="true" />}
                                    <span>{saving ? "Đang lưu…" : remaining > 0 ? `Còn ${remaining}s` : isExamStep ? "Kiểm tra kết quả" : nextResource ? "Đã học xong, học tiếp" : "Hoàn thành khóa học"}</span>
                                  </button>
                                </>
                              );
                            })()
                          ) : nextResource ? (
                            <button type="button" disabled={!nextUnlocked} onClick={() => selectResource(nextResource.id)} className="edu-btn inline-flex h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 sm:px-5">
                              Nội dung tiếp<ChevronRight size={18} aria-hidden="true" />
                            </button>
                          ) : isStudentViewer ? (
                            <span className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 text-sm font-semibold text-white shadow-md shadow-emerald-500/25"><Trophy size={17} aria-hidden="true" />Đã hoàn thành khóa học</span>
                          ) : null}
                        </div>
                      </section>
                    ) : (
                      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
                        <StateIcon icon="book" tone="muted" size="sm" />
                        {resources.length ? "Chọn một nội dung trong danh sách để bắt đầu." : canEdit ? "Thêm bài học và tài liệu đầu tiên cho khóa học." : "Giáo viên chưa thêm nội dung cho khóa học này."}
                      </div>
                    )}
                  </div>
                </div>
                {activeLesson && activeResource && (
                  <section className="mt-6 overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-[var(--shadow-soft)]" aria-label={`Hỏi đáp về ${activeResource.title}`}>
                    <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4 sm:px-6">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white shadow-md shadow-sky-500/25"><MessagesSquare size={18} aria-hidden="true" /></span>
                      <div className="min-w-0">
                        <h4 className="font-display text-base font-bold text-gray-900">Hỏi đáp về nội dung này</h4>
                        <p className="truncate text-xs text-gray-500">Chỗ nào chưa hiểu trong “{activeResource.title}”, hãy hỏi thầy và các bạn.</p>
                      </div>
                    </div>
                    <LessonDiscussion
                      key={`${activeLesson.id}:${activeResource.id}`}
                      classId={classId}
                      courseId={selectedCourse.id}
                      lessonId={activeLesson.id}
                      resourceId={activeResource.id}
                      contextLabel={activeResource.title}
                      defaultOpen
                    />
                  </section>
                )}
                </>
              );
        })()}

        {lessonDraft && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Biểu mẫu bài học">
          <form onSubmit={saveLesson} className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border-2 border-brand-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-extrabold text-gray-900">{lessonDraft.lessonId ? "Chỉnh sửa bài học" : "Bài học mới"}</h3>
              <button type="button" onClick={() => setLessonDraft(null)} className="text-sm font-bold text-gray-500">Đóng</button>
            </div>
            <label className="block text-sm font-bold text-gray-700">
              Tên bài học
              <input
                value={lessonDraft.title}
                onChange={(event) => setLessonDraft({ ...lessonDraft, title: event.target.value })}
                maxLength={160}
                required
                placeholder="Ví dụ: Bài 1 – Sự đồng biến và nghịch biến"
                className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              Mô tả bài học
              <textarea
                value={lessonDraft.description}
                onChange={(event) => setLessonDraft({ ...lessonDraft, description: event.target.value })}
                maxLength={1000}
                rows={3}
                placeholder="Mục tiêu, nội dung hoặc hướng dẫn học…"
                className="mt-1.5 w-full resize-none rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLessonDraft(null)} className="rounded-xl px-4 py-2.5 text-sm font-bold text-gray-600">Hủy</button>
              <button disabled={saving} className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu bài học"}</button>
            </div>
          </form>
          </div>
        )}

        {resourceDraft && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Biểu mẫu tài nguyên">
          <form onSubmit={saveResource} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-3xl border-2 border-brand-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-extrabold text-gray-900">{resourceDraft.resourceId ? "Chỉnh sửa tài nguyên" : "Thêm tài nguyên"}</h3>
              <button type="button" onClick={() => setResourceDraft(null)} className="text-sm font-bold text-gray-500">Đóng</button>
            </div>
            {error && (
              <div className="rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700" role="alert">
                {error}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-bold text-gray-700">Loại tài nguyên
                <select value={resourceDraft.type} onChange={(event) => {
                  const type = event.target.value as ClassResourceType;
                  setResourceDraft({
                    ...resourceDraft,
                    type,
                    ...(type === "exam" ? { source: "link" as const, url: "", storageKey: "", fileName: "", contentType: "", size: 0 } : {}),
                    ...(type === "video" ? {
                      source: "link",
                      url: resourceDraft.source === "upload" ? "" : resourceDraft.url,
                      storageKey: "",
                      fileName: "",
                      contentType: "",
                      size: 0,
                    } : {}),
                  });
                }} className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500">
                  <option value="pdf">PDF / tài liệu</option>
                  <option value="video">Video</option>
                  <option value="slides">PPTX / Google Slides</option>
                  <option value="exam">Bài kiểm tra (đạt điểm sàn mới học tiếp)</option>
                </select>
              </label>
              <label className="text-sm font-bold text-gray-700">Tên tài nguyên
                <input value={resourceDraft.title} onChange={(event) => setResourceDraft({ ...resourceDraft, title: event.target.value })} maxLength={160} required className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500" />
              </label>
            </div>
            {resourceDraft.type === "exam" ? (
              <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
                <label className="text-sm font-bold text-gray-700">Đề của lớp
                  <select value={resourceDraft.examId} required onChange={(event) => {
                    const exam = data?.examOptions?.find((item) => item.id === event.target.value);
                    setResourceDraft({ ...resourceDraft, examId: event.target.value, url: event.target.value ? `/quiz/${event.target.value}` : "", title: resourceDraft.title || exam?.title || "" });
                  }} className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500">
                    <option value="">Chọn đề đã giao cho lớp…</option>
                    {(data?.examOptions ?? []).map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
                  </select>
                  {(data?.examOptions ?? []).length === 0 && <span className="mt-1.5 block text-xs font-normal text-gray-500">Lớp chưa có đề nào. Tạo đề và giao cho lớp này trước.</span>}
                </label>
                <label className="text-sm font-bold text-gray-700">Điểm sàn (thang 10)
                  <input inputMode="decimal" required value={resourceDraft.passScore} onChange={(event) => setResourceDraft({ ...resourceDraft, passScore: event.target.value })} className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500" />
                </label>
              </div>
            ) : (
            <>
            <fieldset>
              <legend className="text-sm font-bold text-gray-700">Nguồn học liệu</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={resourceDraft.type === "video"}
                  onClick={() => setResourceDraft({
                    ...resourceDraft,
                    source: "upload",
                    ...(resourceDraft.source !== "upload" ? { url: "", storageKey: "", fileName: "", contentType: "", size: 0 } : {}),
                  })}
                  className={`rounded-2xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${resourceDraft.source === "upload" ? "border-brand-500 bg-brand-50 shadow-sm" : "border-gray-200 bg-white hover:border-brand-200"}`}
                >
                  <span className="block font-extrabold text-gray-900">⬆ Upload file</span>
                  <span className="mt-1 block text-xs leading-5 text-gray-500">Lưu PDF, DOCX, PPTX hoặc ảnh trực tiếp trong R2.</span>
                </button>
                <button
                  type="button"
                  onClick={() => setResourceDraft({
                    ...resourceDraft,
                    source: "link",
                    ...(resourceDraft.source !== "link" ? { url: "" } : {}),
                    storageKey: "",
                    fileName: "",
                    contentType: "",
                    size: 0,
                  })}
                  className={`rounded-2xl border-2 p-4 text-left transition ${resourceDraft.source === "link" ? "border-brand-500 bg-brand-50 shadow-sm" : "border-gray-200 bg-white hover:border-brand-200"}`}
                >
                  <span className="block font-extrabold text-gray-900">Dán link / Embed</span>
                  <span className="mt-1 block text-xs leading-5 text-gray-500">Google Drive, YouTube, Vimeo, Google Slides hoặc URL công khai.</span>
                </button>
              </div>
              {resourceDraft.type === "video" && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">Video chỉ dùng link embed để tránh chiếm dung lượng và băng thông R2.</p>}
            </fieldset>

            {resourceDraft.source === "upload" && resourceDraft.type !== "video" ? (
              <label className={`block rounded-2xl border-2 border-dashed p-5 text-center text-sm font-bold transition ${uploadingResource ? "cursor-wait border-gray-200 bg-gray-50 text-gray-400" : "cursor-pointer border-brand-200 bg-brand-50/60 text-brand-700 hover:border-brand-400"}`}>
                {uploadingResource ? "Đang upload lên Cloudflare R2…" : resourceDraft.storageKey ? "Đổi file đã upload" : "Chọn file để upload lên R2"}
                <span className="mt-1 block text-xs font-normal text-gray-500">PDF, Word (DOC/DOCX), PowerPoint (PPT/PPTX) hoặc ảnh · tối đa 100 MB · không nhận video</span>
                {resourceDraft.fileName && <span className="mt-2 block text-xs font-semibold text-success-700">✓ {resourceDraft.fileName} ({Math.max(1, Math.round(resourceDraft.size / 1024))} KB)</span>}
                <input
                  type="file"
                  accept={resourceDraft.type === "slides" ? ".ppt,.pptx,.pdf" : ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.svg"}
                  disabled={uploadingResource}
                  className="sr-only"
                  onChange={(event) => {
                    void uploadResourceFile(event.target.files?.[0] ?? null);
                    event.target.value = "";
                  }}
                />
              </label>
            ) : (
              <label className="block text-sm font-bold text-gray-700">Liên kết chia sẻ / embed
                <input
                  type="url"
                  value={resourceDraft.url}
                  onChange={(event) => setResourceDraft({ ...resourceDraft, url: event.target.value })}
                  required
                  placeholder={resourceDraft.type === "video" ? "https://youtube.com/watch?v=... hoặc Vimeo / Google Drive" : "https://drive.google.com/... hoặc liên kết có quyền xem"}
                  className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500"
                />
                <span className="mt-1.5 block text-xs font-normal leading-5 text-gray-400">{resourceDraft.type === "video" ? "Hỗ trợ YouTube, Vimeo và Google Drive. Hệ thống tự chuyển sang URL embed." : "Liên kết phải cho phép người học xem nội dung."}</span>
              </label>
            )}
            <label className="block text-sm font-bold text-gray-700">Thời gian xem tối thiểu (giây)
              <input inputMode="numeric" value={resourceDraft.minSeconds} onChange={(event) => setResourceDraft({ ...resourceDraft, minSeconds: event.target.value.replace(/\D/g, "") })} placeholder={resourceDraft.type === "video" ? "Để trống: 60 giây" : "Để trống: 30 giây"} className="mt-1.5 w-full rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500" />
              <span className="mt-1.5 block text-xs font-normal leading-5 text-gray-400">Học sinh phải mở nội dung ít nhất chừng này giây mới bấm hoàn thành được. Đặt 0 để không yêu cầu.</span>
            </label>
            </>
            )}
            <label className="block text-sm font-bold text-gray-700">Mô tả
              <textarea value={resourceDraft.description} onChange={(event) => setResourceDraft({ ...resourceDraft, description: event.target.value })} maxLength={1000} rows={2} className="mt-1.5 w-full resize-none rounded-xl border-2 border-gray-200 px-4 py-3 font-normal outline-none focus:border-brand-500" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResourceDraft(null)} className="rounded-xl px-4 py-2.5 text-sm font-bold text-gray-600">Hủy</button>
              <button disabled={saving || (resourceDraft.type === "exam" ? !resourceDraft.examId : !resourceDraft.url.trim() || (resourceDraft.source === "upload" && !resourceDraft.storageKey))} className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu tài nguyên"}</button>
            </div>
          </form>
          </div>
        )}
      </section>
  );
  const examPanel = (
<section className="space-y-4" aria-labelledby="exam-section-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">Được giao cho lớp</p>
            <h2 id="exam-section-title" className="mt-1 text-2xl font-extrabold text-gray-900">Bài kiểm tra và bài thi</h2>
          </div>
          {/* Ít đề thì nhìn một lượt là thấy hết: học sinh không cần bộ lọc. */}
          {(!isStudentViewer || data.exams.length >= 6) && <div className="flex flex-wrap gap-2">
            <select aria-label="Lọc theo trạng thái" value={examFilter} onChange={(event) => setExamFilter(event.target.value as "all" | ClassExamStatus)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-brand-500">
              <option value="all">Tất cả trạng thái</option>
              <option value="open">Đang mở</option>
              <option value="upcoming">Sắp mở</option>
              <option value="closed">Đã đóng</option>
            </select>
            <select aria-label="Sắp xếp bài thi" value={examSort} onChange={(event) => setExamSort(event.target.value as "status" | "newest" | "oldest")} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-brand-500">
              <option value="status">Theo trạng thái</option>
              <option value="newest">Mới tạo trước</option>
              <option value="oldest">Cũ tạo trước</option>
            </select>
          </div>}
        </div>

        {visibleExams.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-400">Không có bài kiểm tra trong bộ lọc này.</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleExams.map((exam) => {
              const href = canEdit
                ? `/admin/exam/${exam.id}?classId=${encodeURIComponent(classId)}`
                : exam.submitted && exam.submissionId
                  ? `/student/review/${exam.submissionId}`
                  : `/quiz/${exam.id}`;
              return (
                <ClassExamCard key={exam.id} exam={exam} href={href} canEdit={canEdit} />
              );
            })}
          </div>
        )}
      </section>
  );

  return (
    <div className="space-y-8">
      {showClassHeader && (
        <ClassHero name={data.class.name} subtitle={`Giáo viên: ${data.class.teacherName || "—"}`} description={data.class.description} back={back}>
          {isStudentViewer && pendingExams + pendingAssignments > 0
            ? <HeroChip tone="warn">{pendingExams + pendingAssignments} việc cần làm</HeroChip>
            : isStudentViewer && assignments && !assignmentsFailed && <HeroChip>Đã làm hết bài được giao</HeroChip>}
          {!isStudentViewer && <><HeroChip>{data.courses.length} khóa học</HeroChip><HeroChip>{data.exams.length} bài thi</HeroChip></>}
        </ClassHero>
      )}

      {error && (
        <div className="rounded-2xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">{error}</div>
      )}

      {courseId ? coursePanel : <ClassTabs label="Nội dung lớp học" tabs={[
        {
          id: "overview", label: "Tổng quan", icon: LayoutDashboard,
          content: <ClassOverview
            exams={data.exams}
            assignments={assignments}
            assignmentsFailed={assignmentsFailed}
            onRetryAssignments={() => setAssignmentsVersion((value) => value + 1)}
            courses={overviewCourses}
            isStudent={isStudentViewer}
            classId={classId}
            announcements={<ClassActivityHub classId={classId} teacherMode={teacherMode} section="announcements" />}
          />,
        },
        { id: "courses", label: "Khóa học", icon: BookOpen, content: coursePanel },
        { id: "exams", label: "Bài thi", icon: FileQuestion, badge: isStudentViewer ? pendingExams : 0, content: examPanel },
        { id: "assignments", label: "Bài tập", icon: ClipboardList, badge: isStudentViewer ? pendingAssignments : 0, content: <ClassActivityHub classId={classId} teacherMode={teacherMode} section="assignments" onSubmitted={() => setAssignmentsVersion((value) => value + 1)} /> },
        { id: "rankings", label: "Xếp hạng", icon: Trophy, content: <ClassLeaderboard classId={classId} /> },
        ...(teacherMode ? [{ id: "gradebook", label: "Sổ điểm", icon: ListChecks, content: <ClassGradebook classId={classId} /> }] : []),
        ...(management ? [{ id: "students", label: "Học sinh", icon: Users, badge: managementBadge, content: management }] : []),
      ]} />}

    </div>
  );
}
