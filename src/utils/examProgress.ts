/**
 * Tiến độ làm bài. Ảnh tự luận nộp chung một khung cho cả Phần IV nên không thể
 * biết ảnh thuộc câu nào: đếm riêng số trang, không tính là "câu đã trả lời".
 */
export interface ExamProgress {
  answered: number;
  /** Số câu trả lời trên máy (không gồm tự luận). */
  total: number;
  missing: number;
  percent: number;
  essayCount: number;
  essayPages: number;
  essayLabel: string | null;
}

export function examProgress({ answered, total, essayCount, essayPages }: { answered: number; total: number; essayCount: number; essayPages: number }): ExamProgress {
  const onScreen = Math.max(0, total - essayCount);
  return {
    answered,
    total: onScreen,
    missing: Math.max(0, onScreen - answered),
    percent: onScreen > 0 ? (answered / onScreen) * 100 : essayPages > 0 ? 100 : 0,
    essayCount,
    essayPages,
    essayLabel: essayCount === 0 ? null : essayPages > 0 ? `Tự luận: ${essayPages} trang` : "Tự luận: chưa có ảnh",
  };
}

/** Câu Đúng/Sai chỉ tính là làm xong khi đã chọn đủ 4 ý. */
export function trueFalseState(row: Array<boolean | null> | undefined): "empty" | "partial" | "done" {
  const chosen = (row ?? []).filter((value) => value === true || value === false).length;
  return chosen === 0 ? "empty" : chosen < 4 ? "partial" : "done";
}

/** Số thứ tự các câu trả lời trên máy còn trống hoặc làm dở; tự luận nộp ảnh nên không tính. */
export function unfinishedQuestions(
  questions: Array<{ id: number; type: string }>,
  p1Ans: Record<number, number>, p2Ans: Record<number, (boolean | null)[]>, p3Ans: Record<number, string>,
): number[] {
  return questions.flatMap((question, index) => {
    const done = question.type === "essay"
      || (question.type === "multiple_choice" ? p1Ans[question.id] !== undefined
        : question.type === "true_false" ? trueFalseState(p2Ans[question.id]) === "done"
        : (p3Ans[question.id] ?? "").trim() !== "");
    return done ? [] : [index + 1];
  });
}

/** Phần còn thiếu khi bấm nộp; null khi không thiếu gì. */
export function missingWorkText(progress: ExamProgress): string | null {
  const parts = [
    ...(progress.missing > 0 ? [`${progress.missing} câu chưa làm xong`] : []),
    ...(progress.essayCount > 0 && progress.essayPages === 0 ? ["chưa có ảnh bài tự luận"] : []),
  ];
  return parts.length ? parts.join(" và ") : null;
}

/** Câu hỏi trước khi khóa hẳn phần nộp ảnh tự luận. */
export function essayFinalizeQuestion(pages: number, essayCount: number): string {
  if (pages === 0) return "Em chưa nộp trang nào cho phần tự luận. Vẫn hoàn tất?";
  const target = essayCount > 1 ? `${essayCount} câu tự luận` : "câu tự luận";
  return `Em đã nộp ${pages} trang cho ${target}. Đã đủ bài làm chưa? Hoàn tất rồi thì không gửi thêm ảnh được.`;
}

/** Điểm mỗi câu theo thang thật của đề; null khi phần đó không có điểm hoặc không chia đều được. */
export function pointNote(
  type: string,
  questions: Array<{ type: string }>,
  scoring: { part1TotalScore: number; part3TotalScore: number },
): string | null {
  if (type === "true_false") return "Đúng cả 4 ý được 1 điểm";
  const total = type === "multiple_choice" ? scoring.part1TotalScore : type === "short_answer" ? scoring.part3TotalScore : 0;
  const count = questions.filter((question) => question.type === type).length;
  if (!count || !(total > 0)) return null;
  const each = total / count;
  const rounded = Math.round(each * 100) / 100;
  return `Mỗi câu ${Math.abs(each - rounded) < 1e-9 ? "" : "khoảng "}${rounded.toLocaleString("vi-VN")} điểm`;
}
