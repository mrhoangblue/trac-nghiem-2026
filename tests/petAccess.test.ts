import { describe, expect, test, vi } from "vitest";

const classes = vi.hoisted(() => ({ rows: [] as Array<{ studentIds: string[]; isActive: boolean }> }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebaseAdmin", () => ({ adminDb: { collection: () => ({ where: (_key: string, _op: string, uid: string) => ({ select: () => ({ get: async () => ({ docs: classes.rows.filter((row) => row.studentIds.includes(uid)).map((row) => ({ data: () => row })) }) }) }) }) } }));
import { canHavePet } from "@/lib/studentPet";

describe("cú dành cho học sinh đã vào lớp", () => {
  test("ở trong một lớp đang hoạt động thì có cú; chưa vào lớp hoặc lớp đã đóng thì không", async () => {
    classes.rows = [{ studentIds: ["a"], isActive: true }, { studentIds: ["b"], isActive: false }];
    expect(await canHavePet({ uid: "a", role: "student" })).toBe(true);
    expect(await canHavePet({ uid: "b", role: "student" })).toBe(false);
    expect(await canHavePet({ uid: "c", role: "student" })).toBe(false);
  });
  test("giáo viên xem được để biết học sinh thấy gì", async () => {
    expect(await canHavePet({ uid: "gv", role: "mod" })).toBe(true);
  });
});
