import { describe, expect, test } from "vitest";
import { rejectRepairReason } from "@/utils/latexRepairCheck";

const R = String.raw;
const original = R`\begin{ex} Tính $x$ biết \LenhLa{$x + 2 = 5$}. \choice{$1$}{\True $3$}{$5$}{$7$} \loigiai{Ta có \Rightarrow $x = 3$.}\end{ex}`;

describe("rejectRepairReason", () => {
  test("nhận bản sửa chỉ đổi cách viết", () => {
    const fixed = R`\begin{ex} Tính $x$ biết $x + 2 = 5$. \choice{$1$}{\True $3$}{$5$}{$7$} \loigiai{Ta có $\Rightarrow x = 3$.}\end{ex}`;
    expect(rejectRepairReason(original, fixed)).toBeNull();
  });
  test("từ chối khi đổi đáp án", () => {
    const fixed = R`\begin{ex} Tính $x$ biết $x + 2 = 5$. \choice{\True $1$}{$3$}{$5$}{$7$} \loigiai{Ta có $\Rightarrow x = 3$.}\end{ex}`;
    expect(rejectRepairReason(original, fixed)).toContain("đáp án");
  });
  test("từ chối khi thêm số liệu lạ", () => {
    const fixed = R`\begin{ex} Tính $x$ biết $x + 2 = 9$. \choice{$1$}{\True $3$}{$5$}{$7$} \loigiai{Ta có $\Rightarrow x = 3$.}\end{ex}`;
    expect(rejectRepairReason(original, fixed)).toContain("số liệu");
  });
  test("từ chối khi mất phương án hoặc đổi dạng câu", () => {
    expect(rejectRepairReason(original, R`\begin{ex} Tính $x$ biết $x + 2 = 5$. \choice{$1$}{\True $3$}{$5$} \loigiai{$x = 3$, $7$.}\end{ex}`)).toContain("phương án");
    expect(rejectRepairReason(original, R`\begin{ex} Tính $x$ biết $x + 2 = 5$, $1$, $7$. \shortans{3} \loigiai{$x = 3$.}\end{ex}`)).toContain("dạng câu");
  });
  test("từ chối khi bản sửa vẫn chưa chuẩn hoặc không còn là khối câu hỏi", () => {
    expect(rejectRepairReason(original, original)).toContain("chưa chuẩn");
    expect(rejectRepairReason(original, "Tính $x$ biết $x + 2 = 5$; $1$ $3$ $5$ $7$; $x = 3$. Đây là bản sửa, mời bạn xem lại nội dung.")).toContain("khối câu hỏi");
  });
});
