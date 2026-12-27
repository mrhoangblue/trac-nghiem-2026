import { describe, expect, test } from "vitest";
import { creditPet, creditPractice, decorView, feedPet, newPet, petStage, wearDecor, type PetEvent } from "@/utils/pet";

const now = Date.parse("2026-12-24T03:00:00Z"); // 10 giờ sáng giờ Việt Nam
const HOUR = 3_600_000;
const ev = (key: string, at = now): PetEvent => ({ key, at, kind: "assignment" });

describe("cú học cùng em", () => {
  test("mỗi bài một hạt, cùng một bài không tính hai lần", () => {
    const pet = creditPet(newPet(now), [ev("a"), ev("b")], now);
    expect(pet.seeds).toBe(2);
    expect(creditPet(pet, [ev("a"), ev("b")], now)).toBe(pet);
  });
  test("mỗi ngày tối đa ba hạt, nhưng bài vẫn được đếm để mở đồ trang trí", () => {
    const pet = creditPet(newPet(now), ["a", "b", "c", "d", "e"].map((key) => ev(key)), now);
    expect(pet.seeds).toBe(3);
    expect(pet.assignments).toBe(5);
    expect(creditPet(pet, [ev("mai", now + 24 * HOUR)], now + 24 * HOUR).seeds).toBe(4);
  });
  test("bài nộp trước ngày có cú không tính, bài sáng nay thì có", () => {
    const pet = creditPet(newPet(now), [ev("cu", now - 24 * HOUR), ev("sang", now - 2 * HOUR)], now);
    expect(pet.seeds).toBe(1);
  });
  test("cứ ba câu luyện đúng được một hạt, câu sai không trừ gì", () => {
    let pet = newPet(now);
    for (let i = 0; i < 2; i += 1) pet = creditPractice(pet, true, now);
    expect(pet.seeds).toBe(0);
    pet = creditPractice(pet, false, now);
    pet = creditPractice(pet, true, now);
    expect([pet.fixed, pet.seeds]).toEqual([3, 1]);
  });
  test("chỉ ăn được hạt đang có; lớn lên theo số hạt đã ăn và không tụt lại", () => {
    let pet = { ...newPet(now), seeds: 3 };
    for (let i = 0; i < 5; i += 1) pet = feedPet(pet);
    expect(pet.eaten).toBe(3);
    expect(petStage(2)).toMatchObject({ level: 0, left: 1 });
    expect(petStage(pet.eaten)).toMatchObject({ level: 1, left: 9 });
    expect(petStage(99)).toMatchObject({ level: 4, left: 0 });
  });
  test("chỉ đeo được đồ đã mở, bấm lần nữa là tháo", () => {
    const pet = newPet(now);
    expect(wearDecor(pet, "kinh")).toBe(pet);
    const ready = { ...pet, fixed: 10 };
    expect(wearDecor(ready, "kinh").wear.face).toBe("kinh");
    expect(wearDecor(wearDecor(ready, "kinh"), "kinh").wear.face).toBeUndefined();
    expect(decorView(ready).find((item) => item.id === "kinh")).toMatchObject({ open: true });
    expect(decorView(pet).find((item) => item.id === "kinh")).toMatchObject({ open: false, left: "Còn 10 câu luyện đúng" });
  });
});
