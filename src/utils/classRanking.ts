import type { ClassLeaderboardStudent } from "@/utils/classroomTypes";

export type RankingKey = "completion" | "score";
export interface RankedStudent { student: ClassLeaderboardStudent; rank: number }

const valueOf = (student: ClassLeaderboardStudent, key: RankingKey) => (key === "completion" ? student.completedExamCount : student.bestScoreAverage ?? 0);

/** Chỉ xếp em đã làm ít nhất một bài; bằng giá trị thì cùng hạng. */
export function rankStudents(students: ClassLeaderboardStudent[], key: RankingKey): RankedStudent[] {
  const other: RankingKey = key === "completion" ? "score" : "completion";
  const sorted = students.filter((student) => student.completedExamCount > 0).sort((left, right) => (
    valueOf(right, key) - valueOf(left, key)
    || valueOf(right, other) - valueOf(left, other)
    || left.fullName.localeCompare(right.fullName, "vi")
  ));
  return sorted.map((student) => ({ student, rank: sorted.findIndex((item) => valueOf(item, key) === valueOf(student, key)) + 1 }));
}

/**
 * Bảng điểm cho học sinh: ba bạn đầu và chính em. Điểm trung bình của các bạn còn lại
 * bị bỏ ngay ở máy chủ, không chỉ giấu trên màn hình.
 */
export function scoreBoardForStudent(students: ClassLeaderboardStudent[], viewerId: string): { students: ClassLeaderboardStudent[]; scoreBoard: RankedStudent[] } {
  return {
    scoreBoard: rankStudents(students, "score").filter((row, index) => index < 3 || row.student.studentId === viewerId),
    students: students.map((student) => ({ ...student, bestScoreAverage: null })),
  };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Đề gần nhất so với trung bình các đề trước đó; null khi chưa đủ hai đề. */
export function personalTrend(history: Array<{ score: number }>): { latest: number; previousAverage: number; change: number } | null {
  if (history.length < 2) return null;
  const latest = history[history.length - 1].score;
  const previous = history.slice(0, -1);
  const previousAverage = round(previous.reduce((sum, item) => sum + item.score, 0) / previous.length);
  return { latest, previousAverage, change: round(latest - previousAverage) };
}
