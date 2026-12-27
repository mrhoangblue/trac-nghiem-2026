/**
 * classroomTypes.ts — Type definitions for the Classroom module.
 * These EXTEND the existing schema in examTypes.ts — do not modify that file.
 */

import type { Timestamp } from "firebase/firestore";
import type { PartCounts } from "@/utils/examStructure";

// ── Classroom ─────────────────────────────────────────────────────────────────

/** Firestore: `classes/{classId}` */
export interface ClassDoc {
  classCode: string;       // 6 chars — uppercase A-Z (no O/I) + digits 2-9
  name: string;
  description?: string;
  teacherId: string;
  teacherName: string;
  groupId?: string;
  studentIds: string[];
  maxStudents?: number;
  /** 4 số đầu của số báo danh, riêng cho từng lớp của một giáo viên (xem utils/studentNumber). */
  numberCode?: string;
  /** uid → số thứ tự trong lớp, gồm cả em đã rời lớp. */
  studentRolls?: Record<string, number>;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** Firestore: `class_groups/{groupId}` */
export interface ClassGroupDoc {
  name: string;
  description?: string;
  ownerId: string;
  classIds: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** Firestore: `class_members/{classId_studentId}` */
export interface ClassMemberDoc {
  classId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  joinedAt?: Timestamp;
  requestedAt?: Timestamp;
  reviewedAt?: Timestamp;
  reviewedBy?: string;
  status: "pending" | "active" | "suspended" | "rejected";
}

export type ClassResourceType = "pdf" | "video" | "slides" | "exam";
export type ClassResourceSource = "upload" | "link";

export interface ClassCourseResource {
  id: string;
  title: string;
  description?: string;
  type: ClassResourceType;
  url: string;
  embedUrl: string;
  provider: string;
  source?: ClassResourceSource;
  storageKey?: string;
  fileName?: string;
  contentType?: string;
  size?: number;
  /** Thời gian xem tối thiểu (giây) trước khi được đánh dấu hoàn thành; 0 là không yêu cầu. */
  minSeconds?: number;
  /** Chỉ với type "exam": đề bài và điểm sàn (thang 10) để mở nội dung tiếp theo. */
  examId?: string;
  passScore?: number;
  createdAt: string;
}

export interface ClassCourseLesson {
  id: string;
  title: string;
  description?: string;
  resources: ClassCourseResource[];
  createdAt: string;
}

/** Firestore: `class_courses/{courseId}` */
export interface ClassCourseDoc {
  classId: string;
  teacherId: string;
  title: string;
  description?: string;
  coverImageUrl?: string;
  coverImageKey?: string;
  published: boolean;
  lessons: ClassCourseLesson[];
  /** Dữ liệu phiên bản cũ, được API tự chuyển thành một bài học. */
  resources?: ClassCourseResource[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type ClassExamStatus = "open" | "upcoming" | "closed";

export interface ClassExamSummary {
  id: string;
  title: string;
  description: string;
  questionCount: number;
  duration: number;
  startTime: string | null;
  endTime: string | null;
  createdAt: string | null;
  status: ClassExamStatus;
  /** Số câu từng phần; null với đề cũ. */
  partCounts?: PartCounts | null;
  /** Chỉ giáo viên: số bài tự luận chờ chấm. */
  pendingEssays?: number;
  submitted: boolean;
  submissionId?: string;
  totalScore?: number;
  /** Chỉ học sinh: đã làm mà đề còn mở và còn lượt. */
  canRetake?: boolean;
}

export interface ClassLeaderboardStudent {
  studentId: string;
  fullName: string;
  avatarUrl: string;
  completedExamCount: number;
  /** null: học sinh đang xem không được thấy điểm của bạn này. */
  bestScoreAverage: number | null;
  attemptCount: number;
}

export interface ClassLeaderboardView {
  assignedExamCount: number;
  studentCount: number;
  participatingStudentCount: number;
  viewerStudentId: string | null;
  students: ClassLeaderboardStudent[];
  /** Chỉ có với học sinh: ba bạn điểm cao nhất và chính em. */
  scoreBoard?: Array<{ student: ClassLeaderboardStudent; rank: number }>;
  /** Điểm cao nhất từng đề của chính người xem, cũ trước mới sau. */
  viewerHistory: Array<{ title: string; score: number; atMillis: number }>;
}

export interface ClassAnnouncementView {
  id: string;
  title: string;
  body: string;
  kind: "general" | "assignment";
  assignmentId?: string;
  createdAt: string | null;
}

export interface AssignmentFileView {
  key: string;
  name: string;
  contentType: string;
  size: number;
  downloadUrl?: string;
}

export interface AssignmentSubmissionView {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  files: AssignmentFileView[];
  note: string;
  submittedAt: string | null;
  /** Giáo viên đã công bố điểm. */
  graded?: boolean;
  score?: number;
  comment?: string;
  /** Điểm do AI chấm và công bố, giáo viên chưa sửa. */
  gradedByAi?: boolean;
  /** Chỉ giáo viên: AI đã chấm nháp bài này. */
  hasAiDraft?: boolean;
}

export interface ClassAssignmentView {
  id: string;
  title: string;
  description: string;
  dueAt: string | null;
  acceptingSubmissions: boolean;
  status: "open" | "closed";
  maxScore?: number;
  gradingGuide?: string;
  gradedCount?: number;
  attachment?: AssignmentFileView;
  createdAt: string | null;
  submittedCount?: number;
  totalStudents?: number;
  submissions?: AssignmentSubmissionView[];
  missingStudents?: Array<{ studentId: string; studentName: string; studentEmail: string }>;
  mySubmission?: AssignmentSubmissionView | null;
}

/** Extra fields merged into `users/{uid}` for MOD/Teacher role. */
export interface ModUserExtension {
  phoneNumber?: string;
  /** Lowercase diacritic-stripped tokens for array-contains search. */
  searchKeywords: string[];
}

// ── Anti-cheat exam/submission extensions (kept here to avoid modifying examTypes.ts) ─────

export type ReviewPolicy = "immediate" | "after_end" | "never";

export type { ExamTargetType } from "@/utils/examAudience";
import type { ExamTargetType } from "@/utils/examAudience";

export interface ExamDocExtension {
  classIds: string[];
  /** Xem examAudience.ts: "all" | "classes" | "both" */
  targetType: ExamTargetType;
  targetClassIds: string[];
  isShuffleQuestions: boolean;
  isShuffleOptions: boolean;
  reviewPolicy: ReviewPolicy;
}

export type ActivityAction =
  | "EXAM_START" | "EXAM_SUBMIT"
  | "TAB_BLUR" | "TAB_FOCUS"
  | "WINDOW_BLUR" | "WINDOW_FOCUS"
  | "ANSWER_CHANGED" | "COPY_ATTEMPT" | "PASTE_ATTEMPT";

export interface ActivityLogEntry {
  timestamp: number;
  action: ActivityAction;
  questionId?: number;
  detail?: string;
}

export interface SubmissionDocExtension {
  examStartTime: Timestamp;
  examStatus: "in_progress" | "submitted" | "timeout";
  actualTimeSpent: number;
  activityLogs: ActivityLogEntry[];
  shuffleSeed?: number;
  questionOrder?: number[];
  optionOrders?: Record<number, number[]>;
}

export interface AntiCheatSubmitPayload {
  activityLogs: ActivityLogEntry[];
  actualTimeSpent: number;
  examStartTime: number;
  shuffleSeed?: number;
  questionOrder?: number[];
  optionOrders?: Record<number, number[]>;
}
