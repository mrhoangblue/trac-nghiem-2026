import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");

/** Nội dung khối `match /<collection>/{...} { ... }` đầu tiên. */
function block(collection: string): string {
  const start = rules.indexOf(`match /${collection}/`);
  expect(start, `thiếu khối ${collection}`).toBeGreaterThan(-1);
  const open = rules.indexOf("{", rules.indexOf("}", start - 1) > start ? start : rules.indexOf("{", start) );
  let depth = 0;
  for (let index = rules.indexOf("{", start + `match /${collection}/`.length + 1); index < rules.length; index++) {
    if (rules[index] === "{") depth++;
    if (rules[index] === "}") { depth--; if (depth < 0) return rules.slice(open, index); }
  }
  return rules.slice(start);
}

describe("luật Firestore (kiểm tra tĩnh; test emulator cần Java)", () => {
  it("lớp học không đọc được chỉ vì đã đăng nhập", () => {
    const classes = block("classes");
    const read = classes.slice(classes.indexOf("allow read"), classes.indexOf(";", classes.indexOf("allow read")));
    expect(read).toContain("teacherId");
    expect(read).toContain("studentIds");
    expect(read).not.toMatch(/allow read:\s*if isSignedIn\(\)\s*$/);
  });
  it("nhóm lớp chỉ chủ nhóm hoặc admin đọc", () => {
    expect(block("class_groups")).toMatch(/allow read:[^;]*ownerId/);
  });
  it("collection chưa khai báo bị chặn hoàn toàn", () => {
    expect(rules).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });
  it("bài nộp không cho client tạo hoặc xoá", () => {
    expect(block("submissions")).toContain("allow create, delete: if false;");
  });
});
