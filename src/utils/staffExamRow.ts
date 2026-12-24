/** Một dòng trong danh sách đề của giáo viên. */
export interface StaffExamRow {
  id: string;
  title: string;
  createdAt: number | null;
  questionCount: number;
  part1Count: number;
  part2Count: number;
  part3Count: number;
  part4Count: number;
  /** Còn file nguồn LaTeX để sửa hoặc nhân bản. */
  hasSource: boolean;
  authorEmail: string;
  isShared: boolean;
  isClonedFromShared: boolean;
  gradeLevel: string;
  examType: string;
  maxRetries: number;
}
