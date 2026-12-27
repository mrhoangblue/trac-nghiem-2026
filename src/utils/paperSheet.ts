/** Số báo danh và mã đề học sinh tự tô trên phiếu. Chuỗi theo cột, ô chưa tô là dấu cách. */
export interface SheetId { sbd: string; ma: string }
export const EMPTY_SHEET: SheetId = { sbd: "", ma: "" };
export const SBD_COLUMNS = 8;
export const CODE_COLUMNS = 4;

const clean = (value: unknown, columns: number) => (typeof value === "string" && value.length <= columns && /^[\d ]*$/.test(value) ? value.trimEnd() : "");
export function readSheetId(value: unknown): SheetId {
  const raw = value && typeof value === "object" ? value as Partial<Record<keyof SheetId, unknown>> : {};
  return { sbd: clean(raw.sbd, SBD_COLUMNS), ma: clean(raw.ma, CODE_COLUMNS) };
}

/** Mã đề như in trên đề thi thật: đủ 4 chữ số. */
export const printedCode = (code: string) => code.padStart(CODE_COLUMNS, "0");

export type FillState = "empty" | "partial" | "wrong" | "ok";
/** So số đã tô với số đúng. Như máy chấm: bỏ các số 0 ở đầu, tô lệch cột vẫn nhận; hở ô ở giữa thì không. */
export function fillState(filled: string, expected: string): FillState {
  const digits = filled.trim();
  if (!digits) return "empty";
  const bare = (value: string) => value.replace(/^0+(?=\d)/, "");
  if (!digits.includes(" ") && bare(digits) === bare(expected)) return "ok";
  return digits.replace(/ /g, "").length < bare(expected).length ? "partial" : "wrong";
}

/** Đã tô đủ số chữ số chưa, không cho biết đúng hay sai: lúc đang làm bài em phải tự soát như thi thật. */
export function filledCount(filled: string, expected: string): Exclude<FillState, "wrong"> {
  const count = filled.replace(/ /g, "").length;
  return count === 0 ? "empty" : count < expected.length ? "partial" : "ok";
}

/** Tô hoặc tẩy một ô; mỗi cột chỉ giữ một số. */
export function toggleDigit(filled: string, column: number, digit: string, columns: number): string {
  const cells = Array.from({ length: columns }, (_, index) => filled[index] ?? " ");
  cells[column] = cells[column] === digit ? " " : digit;
  return cells.join("").trimEnd();
}

/** Lỗi tô của một bài thi giấy, để giáo viên biết; rỗng khi đúng hoặc bài không cần tô. */
export function sheetProblems(submission: Record<string, unknown> | undefined): string[] {
  if (!submission?.paperStyle || submission.leftPaper === true || submission.sheetRequired !== true) return [];
  const sheet = readSheetId(submission.sheet);
  const check = (label: string, filled: string, expected: unknown) => {
    if (typeof expected !== "string" || !expected) return [];
    const state = fillState(filled, expected);
    return state === "ok" ? [] : state === "empty" ? [`chưa tô ${label}`] : [`tô sai ${label} (${filled.trim().replace(/ /g, "_")})`];
  };
  return [...check("số báo danh", sheet.sbd, submission.studentNumber), ...check("mã đề", sheet.ma, submission.examCode)];
}
