/**
 * Câu nhập từ Word/PDF không có phương án, không có đáp án và không có \dapso{}:
 * máy không biết là trả lời ngắn hay tự luận nên để \shortans{} rỗng. Các hàm ở
 * đây tìm những câu đó và ghi lựa chọn của giáo viên vào chính mã nguồn.
 */
export interface UnclassifiedQuestion {
  /** Số thứ tự của khối ex/bt trong nguồn, tính từ 1. */
  number: number;
  excerpt: string;
}

export type UnclassifiedChoice = { type: "essay" } | { type: "short_answer"; answer: string };

const EMPTY_SHORTANS = /\\shortans(\s*\[[^\]]*\])?\s*\{\s*\}/;

interface Block { number: number; start: number; content: string }

function emptyBlocks(source: string): Block[] {
  // Che dòng chú thích bằng khoảng trắng cùng độ dài để vị trí không lệch.
  const visible = source.replace(/(?<!\\)%[^\n]*/g, (comment) => " ".repeat(comment.length));
  return Array.from(visible.matchAll(/\\begin\{(ex|bt)\}[\s\S]*?\\end\{\1\}/g))
    .map((match, index) => ({ number: index + 1, start: match.index, content: match[0] }))
    .filter((block) => EMPTY_SHORTANS.test(block.content) && !/\\choice(TF)?\b/.test(block.content));
}

export function findUnclassifiedQuestions(source: string): UnclassifiedQuestion[] {
  return emptyBlocks(source).map((block) => ({
    number: block.number,
    excerpt: block.content
      .replace(/\\(begin|end)\{(ex|bt)\}/g, "")
      .replace(/\\examimage\{[^}]*\}/g, "")
      .split(EMPTY_SHORTANS)[0].replace(/\s+/g, " ").trim().slice(0, 140),
  }));
}

function balanced(text: string): boolean {
  let depth = 0;
  for (const char of text.replace(/\\[{}\\]/g, "")) {
    if (char === "{") depth += 1;
    if (char === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

/** Trả về nguồn mới; câu không còn mơ hồ hoặc đáp án không hợp lệ thì giữ nguyên. */
export function resolveUnclassified(source: string, numbers: number[], choice: UnclassifiedChoice): string {
  if (choice.type === "short_answer" && (!choice.answer.trim() || !balanced(choice.answer) || /(?<!\\)%/.test(choice.answer))) return source;
  let next = source;
  // Sửa từ cuối lên để vị trí các khối phía trước không đổi.
  for (const block of emptyBlocks(source).reverse()) {
    if (!numbers.includes(block.number)) continue;
    const match = EMPTY_SHORTANS.exec(block.content)!;
    const at = block.start + match.index;
    const command = choice.type === "essay" ? "\\dapso{}" : `\\shortans${match[1] ?? ""}{${choice.answer.trim()}}`;
    next = next.slice(0, at) + command + next.slice(at + match[0].length);
  }
  return next;
}
