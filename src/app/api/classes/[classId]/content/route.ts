import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { studentNumberIn } from "@/lib/classNumbering";
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { deleteFromR2, getR2ObjectMetadata } from "@/lib/r2Storage";
import { verifyAuth, type AuthContextData } from "@/lib/verifyAuth";
import { examStatus } from "@/lib/examAccess";
import { normalizeResourceLink } from "@/utils/classResourceLinks";
import { compareCourseTitles, flattenCourseResources, progressDocumentId, resourceBlocker } from "@/utils/courseProgress";
import { loadStudentResults } from "@/lib/examResults";
import { examQuestionCount, loadClassExams } from "@/lib/examSummaryQuery";
import type { ExamResultSummary } from "@/utils/examResultSummary";
import { canRetake } from "@/utils/examCatalog";
import { partCountsFromDoc } from "@/utils/examStructure";
import type {
  ClassCourseLesson,
  ClassCourseResource,
  ClassResourceSource,
  ClassResourceType,
} from "@/utils/classroomTypes";

interface RouteParams {
  params: Promise<{ classId: string }>;
}

interface RequestBody {
  action?: unknown;
  courseId?: unknown;
  lessonId?: unknown;
  resourceId?: unknown;
  direction?: unknown;
  title?: unknown;
  description?: unknown;
  coverImageUrl?: unknown;
  coverImageKey?: unknown;
  published?: unknown;
  type?: unknown;
  url?: unknown;
  source?: unknown;
  storageKey?: unknown;
  fileName?: unknown;
  contentType?: unknown;
  size?: unknown;
  examId?: unknown;
  passScore?: unknown;
  minSeconds?: unknown;
}

interface ClassAccess {
  authUser: AuthContextData;
  classRef: FirebaseFirestore.DocumentReference;
  classData: FirebaseFirestore.DocumentData;
  isTeacher: boolean;
}

function textValue(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const valueTrimmed = value.trim();
  return valueTrimmed.length <= maxLength ? valueTrimmed : null;
}

function optionalHttpUrl(value: unknown): string | null {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function optionalStorageKey(value: unknown, prefix: "learning-materials/" | "course-assets/"): string | null {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.length > 1000) return null;
  const normalized = value.trim().replace(/^\/+/, "");
  return normalized.startsWith(prefix) ? normalized : null;
}

async function ownsCourseUpload(key: string, uid: string): Promise<boolean> {
  try {
    const { metadata } = await getR2ObjectMetadata(key);
    return metadata.uploadedby === uid && !metadata.purpose;
  } catch {
    return false;
  }
}

async function deleteStoredObjects(keys: Array<string | undefined>, uid: string): Promise<void> {
  const uniqueKeys = [...new Set(keys.filter((key): key is string => Boolean(key)))];
  await Promise.allSettled(uniqueKeys.map(async (key) => {
    if (!key.startsWith("learning-materials/") && !key.startsWith("course-assets/")) return;
    if (await ownsCourseUpload(key, uid)) await deleteFromR2(key);
  }));
}

function toIso(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return null;
}

async function getAccess(request: NextRequest, classId: string): Promise<ClassAccess | NextResponse> {
  const authUser = await verifyAuth(request);
  if (!authUser) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const classRef = adminDb.collection("classes").doc(classId);
  const classSnapshot = await classRef.get();
  if (!classSnapshot.exists) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const classData = classSnapshot.data() ?? {};
  const isTeacher = classData.teacherId === authUser.uid || authUser.role === "admin";
  const isStudent = Array.isArray(classData.studentIds) && classData.studentIds.includes(authUser.uid);
  if (!isTeacher && !isStudent) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  return { authUser, classRef, classData, isTeacher };
}

async function getCourse(classId: string, courseId: string) {
  const courseRef = adminDb.collection("class_courses").doc(courseId);
  const courseSnapshot = await courseRef.get();
  if (!courseSnapshot.exists || courseSnapshot.data()?.classId !== classId) return null;
  return { courseRef, courseSnapshot };
}

function serializeCourse(document: FirebaseFirestore.DocumentSnapshot) {
  const data = document.data() ?? {};
  return {
    id: document.id,
    title: String(data.title ?? "Khóa học chưa đặt tên"),
    description: String(data.description ?? ""),
    coverImageUrl: typeof data.coverImageUrl === "string" ? data.coverImageUrl : "",
    coverImageKey: typeof data.coverImageKey === "string" ? data.coverImageKey : "",
    published: Boolean(data.published),
    lessons: normalizeLessons(data),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function normalizeLessons(data: FirebaseFirestore.DocumentData): ClassCourseLesson[] {
  const lessons = Array.isArray(data.lessons)
    ? data.lessons.map((lesson: Partial<ClassCourseLesson>) => ({
        id: String(lesson.id ?? ""),
        title: String(lesson.title ?? "Bài học chưa đặt tên"),
        description: String(lesson.description ?? ""),
        resources: Array.isArray(lesson.resources) ? lesson.resources : [],
        createdAt: typeof lesson.createdAt === "string" ? lesson.createdAt : new Date(0).toISOString(),
      }))
    : [];

  const legacyResources = Array.isArray(data.resources)
    ? data.resources as ClassCourseResource[]
    : [];
  if (legacyResources.length > 0) {
    lessons.unshift({
      id: "legacy-resources",
      title: "Tài liệu khóa học",
      description: "Các tài nguyên đã được thêm trước khi khóa học hỗ trợ bài học.",
      resources: legacyResources,
      createdAt: new Date(0).toISOString(),
    });
  }
  return lessons;
}

async function pendingEssayCount(examId: string): Promise<number> {
  const snapshot = await adminDb.collection("submissions")
    .where("examId", "==", examId).where("gradingStatus", "==", "pending")
    .select("isTeacherPreview").get();
  return snapshot.docs.filter((item) => item.data().isTeacherPreview !== true).length;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { classId } = await params;
    const access = await getAccess(request, classId);
    if (access instanceof NextResponse) return access;

    const requestedCourseId = request.nextUrl.searchParams.get("courseId")?.trim() ?? "";
    const classInfo = {
      id: classId,
      name: String(access.classData.name ?? "Lớp học"),
      description: String(access.classData.description ?? ""),
      teacherName: String(access.classData.teacherName ?? ""),
      studentNumber: access.isTeacher || requestedCourseId ? null : await studentNumberIn(classId, access.classData, access.authUser.uid)
        .catch((error) => { console.error("Load student number failed:", error); return null; }),
    };

    if (requestedCourseId) {
      const course = await getCourse(classId, requestedCourseId);
      if (!course || (!access.isTeacher && course.courseSnapshot.data()?.published !== true)) {
        return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }

      const serialized = serializeCourse(course.courseSnapshot);
      const progress: Record<string, string[]> = {};
      if (!access.isTeacher) {
        const progressSnapshot = await adminDb
          .collection("class_course_progress")
          .doc(progressDocumentId(classId, serialized.id, access.authUser.uid))
          .get();
        const completed = progressSnapshot.data()?.completedResourceIds;
        progress[serialized.id] = Array.isArray(completed) ? completed : [];
      }

      const responseCourse = access.isTeacher
        ? serialized
        : (() => {
            const completed = new Set(progress[serialized.id] ?? []);
            return {
              ...serialized,
              lessons: serialized.lessons.map((lesson) => ({
                ...lesson,
                resources: lesson.resources.map((resource) => {
                  return resourceBlocker(serialized.lessons, resource.id, completed) === null ? resource : { ...resource, url: "", embedUrl: "", storageKey: undefined, examId: undefined };
                }),
              })),
            };
          })();

      let examOptions: Array<{ id: string; title: string }> = [];
      if (access.isTeacher) {
        const options = await loadClassExams(classId, ["title"]);
        examOptions = options.map((item) => ({ id: item.id, title: String(item.data().title ?? "Bài kiểm tra") }));
      }
      return NextResponse.json({
        class: classInfo,
        viewerRole: access.isTeacher ? "teacher" : "student",
        courses: [responseCourse],
        exams: [],
        examOptions,
        progress,
      });
    }

    // Kết quả đã tóm tắt theo đề: không phải đọc toàn bộ bài nộp của học sinh.
    const [courseSnapshot, examDocuments, results] = await Promise.all([
      adminDb.collection("class_courses").where("classId", "==", classId).get(),
      loadClassExams(classId),
      access.isTeacher
        ? new Map<string, ExamResultSummary>()
        : loadStudentResults(access.authUser.uid, access.authUser.email ?? ""),
    ]);

    const fullCourses = courseSnapshot.docs
      .filter((course) => access.isTeacher || course.data().published === true)
      .map(serializeCourse)
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    // Học sinh thấy Chương I trước; giáo viên giữ thứ tự mới tạo trước để tìm khóa vừa làm.
    if (!access.isTeacher) fullCourses.sort((a, b) => compareCourseTitles(a.title, b.title));

    const progress: Record<string, string[]> = {};
    if (!access.isTeacher && fullCourses.length > 0) {
      const refs = fullCourses.map((course) => adminDb
        .collection("class_course_progress")
        .doc(progressDocumentId(classId, course.id, access.authUser.uid)));
      const snapshots = await adminDb.getAll(...refs);
      snapshots.forEach((snapshot, index) => {
        const completed = snapshot.data()?.completedResourceIds;
        progress[fullCourses[index].id] = Array.isArray(completed) ? completed : [];
      });
    }

    const courses = fullCourses.map((course) => ({
      id: course.id,
      title: course.title,
      description: course.description,
      coverImageUrl: course.coverImageUrl,
      coverImageKey: course.coverImageKey,
      published: course.published,
      lessons: [],
      lessonCount: course.lessons.length,
      resourceCount: flattenCourseResources(course.lessons).length,
      completedResourceCount: (progress[course.id] ?? []).length,
      createdAt: course.createdAt,
      updatedAt: course.updatedAt,
    }));

    const exams = await Promise.all(examDocuments.map(async (document) => {
      const data = document.data();
      const result = results.get(document.id);
      const submission = result ? { id: result.latestSubmissionId, totalScore: result.latestTotal ?? undefined } : undefined;
      const partCounts = partCountsFromDoc(data);
      return {
        id: document.id,
        title: String(data.title ?? "Bài kiểm tra chưa đặt tên"),
        description: String(data.description ?? ""),
        questionCount: await examQuestionCount(document),
        duration: Number(data.duration ?? 0),
        startTime: typeof data.startTime === "string" ? data.startTime : null,
        endTime: typeof data.endTime === "string" ? data.endTime : null,
        createdAt: toIso(data.createdAt),
        status: examStatus(data.startTime, data.endTime),
        partCounts,
        // Giáo viên: chỉ đề có tự luận mới phải chấm tay, nên chỉ đọc bài của những đề đó.
        ...(access.isTeacher && partCounts?.p4 ? { pendingEssays: await pendingEssayCount(document.id) } : {}),
        submitted: Boolean(submission),
        ...(result && submission && {
          submissionId: submission.id, totalScore: submission.totalScore,
          canRetake: canRetake(examStatus(data.startTime, data.endTime), Number(data.maxRetries ?? 1), result.attempts),
        }),
      };
    }));

    return NextResponse.json({
      class: classInfo,
      viewerRole: access.isTeacher ? "teacher" : "student",
      courses,
      exams,
      progress,
    });
  } catch (error) {
    console.error("GET /api/classes/[classId]/content failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { classId } = await params;
    const access = await getAccess(request, classId);
    if (access instanceof NextResponse) return access;
    if (!access.isTeacher) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const title = textValue(body?.title, 120);
    const description = textValue(body?.description ?? "", 1000);
    const coverImageUrl = optionalHttpUrl(body?.coverImageUrl);
    const coverImageKey = optionalStorageKey(body?.coverImageKey, "course-assets/");
    if (!title || description === null || coverImageUrl === null || coverImageKey === null || typeof body?.published !== "boolean") {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }

    if (coverImageKey && !await ownsCourseUpload(coverImageKey, access.authUser.uid)) {
      return NextResponse.json({ error: "INVALID_FILE" }, { status: 400 });
    }
    const courseRef = adminDb.collection("class_courses").doc();
    await courseRef.set({
      classId,
      teacherId: access.authUser.uid,
      title,
      description,
      coverImageUrl,
      coverImageKey,
      published: body.published,
      lessons: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ id: courseRef.id }, { status: 201 });
  } catch (error) {
    console.error("POST /api/classes/[classId]/content failed:", error);
    return NextResponse.json({ error: "CREATE_FAILED" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { classId } = await params;
    const access = await getAccess(request, classId);
    if (access instanceof NextResponse) return access;
    if (!access.isTeacher) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const courseId = textValue(body?.courseId, 200);
    if (!courseId) {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    const course = await getCourse(classId, courseId);
    if (!course) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

    const data = course.courseSnapshot.data() ?? {};
    const lessons = normalizeLessons(data);

    if (body?.action === "update_course") {
      const title = textValue(body.title, 120);
      const description = textValue(body.description ?? "", 1000);
      const coverImageUrl = optionalHttpUrl(body.coverImageUrl);
      const coverImageKey = optionalStorageKey(body.coverImageKey, "course-assets/");
      if (!title || description === null || coverImageUrl === null || coverImageKey === null || typeof body.published !== "boolean") {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      const previousCoverImageKey = typeof data.coverImageKey === "string" ? data.coverImageKey : undefined;
      if (coverImageKey && coverImageKey !== previousCoverImageKey && !await ownsCourseUpload(coverImageKey, access.authUser.uid)) {
        return NextResponse.json({ error: "INVALID_FILE" }, { status: 400 });
      }
      await course.courseRef.update({
        title,
        description,
        coverImageUrl,
        coverImageKey,
        published: body.published,
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (previousCoverImageKey && previousCoverImageKey !== coverImageKey) {
        await deleteStoredObjects([previousCoverImageKey], access.authUser.uid);
      }
      return NextResponse.json({ success: true });
    }

    if (body?.action === "save_lesson") {
      const title = textValue(body.title, 160);
      const description = textValue(body.description ?? "", 1000);
      if (!title || description === null) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      const lessonId = textValue(body.lessonId, 200);
      const existingIndex = lessonId ? lessons.findIndex((item) => item.id === lessonId) : -1;
      if (existingIndex < 0 && lessons.length >= 100) {
        return NextResponse.json({ error: "LESSON_LIMIT" }, { status: 400 });
      }
      const lesson: ClassCourseLesson = {
        id: existingIndex >= 0 ? lessons[existingIndex].id : adminDb.collection("class_courses").doc().id,
        title,
        description,
        resources: existingIndex >= 0 ? lessons[existingIndex].resources : [],
        createdAt: existingIndex >= 0 ? lessons[existingIndex].createdAt : new Date().toISOString(),
      };
      if (existingIndex >= 0) lessons[existingIndex] = lesson;
      else lessons.push(lesson);
      await course.courseRef.update({
        lessons,
        resources: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, lesson });
    }

    if (body?.action === "delete_lesson") {
      const lessonId = textValue(body.lessonId, 200);
      if (!lessonId) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      const deletedLesson = lessons.find((item) => item.id === lessonId);
      await course.courseRef.update({
        lessons: lessons.filter((item) => item.id !== lessonId),
        resources: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await deleteStoredObjects((deletedLesson?.resources ?? []).map((resource) => resource.storageKey), access.authUser.uid);
      return NextResponse.json({ success: true });
    }

    if (body?.action === "move_lesson") {
      const lessonId = textValue(body.lessonId, 200);
      const direction = body.direction === "up" ? -1 : body.direction === "down" ? 1 : 0;
      const index = lessonId ? lessons.findIndex((item) => item.id === lessonId) : -1;
      const nextIndex = index + direction;
      if (!direction || index < 0 || nextIndex < 0 || nextIndex >= lessons.length) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      [lessons[index], lessons[nextIndex]] = [lessons[nextIndex], lessons[index]];
      await course.courseRef.update({
        lessons,
        resources: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true });
    }

    if (body?.action === "save_resource") {
      const title = textValue(body.title, 160);
      const description = textValue(body.description ?? "", 1000);
      const type = body.type as ClassResourceType;
      const source = body.source as ClassResourceSource;
      const storageKey = optionalStorageKey(body.storageKey, "learning-materials/");
      const fileName = textValue(body.fileName ?? "", 255);
      const contentType = textValue(body.contentType ?? "", 200);
      const size = Number(body.size ?? 0);
      if (
        !title
        || description === null
        || !["pdf", "video", "slides", "exam"].includes(type)
        || (type !== "exam" && !["upload", "link"].includes(source))
        || storageKey === null
        || fileName === null
        || contentType === null
        || !Number.isFinite(size)
        || size < 0
        || (source === "upload" && (!storageKey || type === "video"))
      ) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      let examLink: { examId: string; passScore: number } | null = null;
      if (type === "exam") {
        const examId = textValue(body.examId, 200);
        const passScore = Number(body.passScore);
        if (!examId || !Number.isFinite(passScore) || passScore < 0 || passScore > 10) {
          return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
        }
        const examSnapshot = await adminDb.collection("exams").doc(examId).get();
        const examData = examSnapshot.data();
        const forClass = Array.isArray(examData?.targetClassIds) && examData.targetClassIds.includes(classId)
          || Array.isArray(examData?.classIds) && examData.classIds.includes(classId);
        if (!examSnapshot.exists || !forClass) return NextResponse.json({ error: "EXAM_NOT_IN_CLASS" }, { status: 400 });
        examLink = { examId, passScore: Math.round(passScore * 100) / 100 };
      }
      const minSecondsRaw = body.minSeconds;
      const minSeconds = minSecondsRaw === undefined || minSecondsRaw === null || minSecondsRaw === "" ? undefined : Number(minSecondsRaw);
      if (minSeconds !== undefined && (!Number.isFinite(minSeconds) || minSeconds < 0 || minSeconds > 3600)) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      const normalized = examLink
        ? { url: `/quiz/${examLink.examId}`, embedUrl: `/quiz/${examLink.examId}`, provider: "Bài kiểm tra" }
        : normalizeResourceLink(typeof body.url === "string" ? body.url : "", type);
      if (!normalized) {
        return NextResponse.json({ error: type === "video" ? "VIDEO_EMBED_REQUIRED" : "INVALID_URL" }, { status: 400 });
      }

      const lessonId = textValue(body.lessonId, 200);
      const lessonIndex = lessonId ? lessons.findIndex((item) => item.id === lessonId) : -1;
      if (lessonIndex < 0) {
        return NextResponse.json({ error: "LESSON_NOT_FOUND" }, { status: 404 });
      }
      const resources = [...lessons[lessonIndex].resources];
      const resourceId = textValue(body.resourceId, 200);
      const existingIndex = resourceId ? resources.findIndex((item) => item.id === resourceId) : -1;
      if (existingIndex < 0 && resources.length >= 100) {
        return NextResponse.json({ error: "RESOURCE_LIMIT" }, { status: 400 });
      }
      if (!examLink && source === "upload" && storageKey !== resources[existingIndex]?.storageKey
        && !await ownsCourseUpload(storageKey, access.authUser.uid)) {
        return NextResponse.json({ error: "INVALID_FILE" }, { status: 400 });
      }
      const resource: ClassCourseResource = {
        id: existingIndex >= 0 ? resources[existingIndex].id : adminDb.collection("class_courses").doc().id,
        title,
        description,
        type,
        source: examLink ? "link" : source,
        ...normalized,
        ...(examLink ? examLink : minSeconds !== undefined ? { minSeconds: Math.round(minSeconds) } : {}),
        ...(source === "upload" && !examLink && {
          storageKey,
          fileName,
          contentType,
          size,
        }),
        createdAt: existingIndex >= 0 ? resources[existingIndex].createdAt : new Date().toISOString(),
      };
      const previousStorageKey = existingIndex >= 0 ? resources[existingIndex].storageKey : undefined;
      if (existingIndex >= 0) resources[existingIndex] = resource;
      else resources.push(resource);
      lessons[lessonIndex] = { ...lessons[lessonIndex], resources };

      await course.courseRef.update({
        lessons,
        resources: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (previousStorageKey && previousStorageKey !== resource.storageKey) {
        await deleteStoredObjects([previousStorageKey], access.authUser.uid);
      }
      return NextResponse.json({ success: true, resource });
    }

    if (body?.action === "delete_resource") {
      const lessonId = textValue(body.lessonId, 200);
      const lessonIndex = lessonId ? lessons.findIndex((item) => item.id === lessonId) : -1;
      const resourceId = textValue(body.resourceId, 200);
      if (!resourceId || lessonIndex < 0) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      const deletedResource = lessons[lessonIndex].resources.find((item) => item.id === resourceId);
      lessons[lessonIndex] = {
        ...lessons[lessonIndex],
        resources: lessons[lessonIndex].resources.filter((item) => item.id !== resourceId),
      };
      await course.courseRef.update({
        lessons,
        resources: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await deleteStoredObjects([deletedResource?.storageKey], access.authUser.uid);
      return NextResponse.json({ success: true });
    }

    if (body?.action === "move_resource") {
      const lessonId = textValue(body.lessonId, 200);
      const lessonIndex = lessonId ? lessons.findIndex((item) => item.id === lessonId) : -1;
      const resourceId = textValue(body.resourceId, 200);
      const direction = body.direction === "up" ? -1 : body.direction === "down" ? 1 : 0;
      if (lessonIndex < 0) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      const resources = [...lessons[lessonIndex].resources];
      const index = resourceId ? resources.findIndex((item) => item.id === resourceId) : -1;
      const nextIndex = index + direction;
      if (!direction || index < 0 || nextIndex < 0 || nextIndex >= resources.length) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      [resources[index], resources[nextIndex]] = [resources[nextIndex], resources[index]];
      lessons[lessonIndex] = { ...lessons[lessonIndex], resources };
      await course.courseRef.update({
        lessons,
        resources: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  } catch (error) {
    console.error("PATCH /api/classes/[classId]/content failed:", error);
    return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { classId } = await params;
    const access = await getAccess(request, classId);
    if (access instanceof NextResponse) return access;
    if (!access.isTeacher) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const courseId = request.nextUrl.searchParams.get("courseId")?.trim();
    if (!courseId) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    const course = await getCourse(classId, courseId);
    if (!course) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const courseData = course.courseSnapshot.data() ?? {};
    const storedKeys = [
      typeof courseData.coverImageKey === "string" ? courseData.coverImageKey : undefined,
      ...flattenCourseResources(normalizeLessons(courseData)).map((resource) => resource.storageKey),
    ];
    const progressSnapshot = await adminDb
      .collection("class_course_progress")
      .where("courseId", "==", courseId)
      .get();
    for (let offset = 0; offset < progressSnapshot.docs.length; offset += 450) {
      const batch = adminDb.batch();
      progressSnapshot.docs.slice(offset, offset + 450).forEach((document) => batch.delete(document.ref));
      await batch.commit();
    }
    await course.courseRef.delete();
    await deleteStoredObjects(storedKeys, access.authUser.uid);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/classes/[classId]/content failed:", error);
    return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
  }
}
