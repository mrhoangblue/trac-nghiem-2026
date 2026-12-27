import { fitsPaper, normalizePaperMode, PAPER_CAPACITY, resolvePaperStyle } from "@/utils/paperMode";
import { acceptsInk, inkExpired, inkObjectKey } from "@/utils/paperInk";
import { normalizeAnswer } from "@/utils/examTypes";
import type { ParsedQuestion } from "@/utils/latexParser";
import { describe, expect, it } from "vitest";
import mau from "@/lib/toPhieu/phieu.json";
import { laVuotDoc } from "@/lib/toPhieu/logic";
import { dongGoi, gopNhap, moGoi } from "@/lib/toPhieu/mucNhap";
import { BAI_TRONG, chonMau, chuoiThanhO, lapBang, luuThanhO, nhanNet, oDaTo, oThanhLuu, p3SaiCach, soSanh, tenCau, toO, tuDapAn, type BaiLam, type MauPhieu, type Pt } from "@/lib/toPhieu/logic";

describe("lưu nháp", () => {
  it("gói rồi mở lại vẫn đúng nét, sai số không nhìn thấy được", () => {
    const net: Pt[] = Array.from({ length: 200 }, (_, i) => [0.1 + i * 0.003, 0.5 + 0.05 * Math.sin(i / 9)]);
    const mo = moGoi(dongGoi({ de: null, muc: { "multiple_choice-1": { vong: { 2: [[-15.3, 2.1], [0, 14.9], [15.2, 0.4]] }, nhap: [net] }, trong: { vong: {}, nhap: [] } } }))!.muc;
    expect(Object.keys(mo)).toEqual(["multiple_choice-1"]);
    for (const [x, y] of mo["multiple_choice-1"].nhap[0]) expect(Math.min(...net.map((p) => Math.hypot(p[0] - x, p[1] - y)))).toBeLessThan(0.0005);
    expect(mo["multiple_choice-1"].vong[2][1][1]).toBeCloseTo(14.9, 0);
  });
  it("vẽ trước khi bản cũ tải xong thì gộp, không mất nét nào", () => {
    const m = (x: number) => ({ vong: {}, nhap: [[[x, x]]] as Pt[][] });
    const r = gopNhap({ muc: { a: m(1), b: m(1) }, de: { p1: { 1: 0, 2: 0 }, p2: {}, p3: {} } }, { muc: { b: m(2) }, de: { p1: { 2: 3 }, p2: {}, p3: {} } });
    expect(r.muc).toEqual({ a: m(1), b: m(2) });
    expect(r.de?.p1).toEqual({ 1: 0, 2: 3 });
  });
  it("dữ liệu hỏng thì bỏ qua, không làm vỡ bài", () => {
    for (const s of [null, "", "{", "null", '{"v":9}']) expect(moGoi(s)).toBeNull();
    const nua = moGoi('{"v":1,"cau":{"a-1":{"o":{"0":"x"},"n":[[1,2,"3"],[3,0]],"w":[0,1]}}}');
    expect(nua).toEqual({ de: null, muc: { "a-1": { vong: {}, nhap: [[[0.001, 0]]] } } });
  });
});

const M = mau as unknown as Record<string, MauPhieu>;
const vong = (cx: number, cy: number, rx: number, ry = rx, phan = 1): Pt[] =>
  Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * 2 * Math.PI * phan; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
const doc: Pt[] = [[20, 20], [20, 70], [20, 120], [20, 170]];

describe("nét khoanh", () => {
  it("nhận đúng chữ được khoanh, kể cả vòng chưa khép hẳn", () => {
    expect(nhanNet(vong(20, 70, 18), doc)).toEqual({ kieu: "khoanh", dich: 1 });
    expect(nhanNet(vong(22, 118, 20, 14, 0.85), doc)).toEqual({ kieu: "khoanh", dich: 2 });
  });
  it("khoanh lệch vẫn nhận, trùm hai chữ thì không đoán", () => {
    expect(nhanNet(vong(31, 72, 10), doc)).toEqual({ kieu: "khoanh", dich: 1 });
    expect(nhanNet(vong(20, 95, 20, 45), doc)).toEqual({ kieu: "nhieu" });
  });
  it("nét ngang qua chữ là gạch bỏ, nét ở chỗ khác là nháp", () => {
    expect(nhanNet([[4, 72], [12, 71], [20, 70], [38, 68]], doc)).toEqual({ kieu: "gach", dich: 1 });
    expect(nhanNet([[200, 72], [240, 71], [300, 70]], doc)).toEqual({ kieu: "nhap" });
    expect(nhanNet(vong(300, 70, 18), doc)).toEqual({ kieu: "nhap" });
  });
});

describe("phiếu", () => {
  it("mỗi ô chỉ ra đúng một đáp án, tô lại thì tẩy", () => {
    const sai: string[] = [];
    let dem = 0;
    for (const [ten, m] of Object.entries(M)) {
      const traLoi = m.bubbles.filter((o) => o[0].startsWith("P"));
      for (const o of traLoi) {
        const b = toO(BAI_TRONG, o), tay = toO(b, o);
        const dung = traLoi.every((x) => oDaTo(b, x) === (x === o) && !oDaTo(tay, x));
        if (!dung) sai.push(`${ten} ${o.slice(0, 3).join("-")}`);
        dem++;
      }
    }
    expect(sai).toEqual([]);
    expect(dem).toBeGreaterThan(1500);
  });
  it("chọn đúng mẫu theo cấu trúc đề", () => {
    expect(chonMau(M, [12, 4, 6])).toBe("toan");
    expect(chonMau(M, [18, 4, 6])).toBe("a4");
    expect(chonMau(M, [30, 6, 6])).toBe("a4");
    expect(chonMau(M, [50, 0, 0])).toBeNull();
  });
  it("đáp số không vừa 4 cột thì báo, không cắt bớt", () => {
    expect(chuoiThanhO("6,9")).toEqual(["6", ",", "9", ""]);
    expect(chuoiThanhO("-1.5")).toEqual(["-", "1", ",", "5"]);
    for (const s of ["18000", "16,25", ",5", "123,", "1-2"]) expect(chuoiThanhO(s)).toBeNull();
    expect(p3SaiCach(["1", "", "2", ""])).toBe(true);
    expect(p3SaiCach(["", "1", "2", ""])).toBe(false);
  });
  it("chỉ ra câu tô lệch với đề", () => {
    const de: BaiLam = { p1: { 1: 1, 2: 0 }, p2: { 1: [true, null, null, null] }, p3: { 1: ["1", "0", "", ""] } };
    const phieu: BaiLam = { p1: { 1: 2, 2: 0 }, p2: { 1: [true, true, true, true] }, p3: {} };
    const r = soSanh(de, phieu, [2, 1, 1]);
    expect(r.lech.map((l) => l.cau)).toEqual(["Phần I, câu 1", "Phần III, câu 1"]);
    expect(r.trong).toEqual(["III.1"]);
  });
});

describe("đề thật ↔ phiếu", () => {
  const cau = [{ id: 7, type: "multiple_choice" }, { id: 3, type: "multiple_choice" }, { id: 9, type: "true_false" }, { id: 1, type: "short_answer" }];
  it("đổi id câu sang số trên phiếu, đánh số lại mỗi phần", () => {
    const bang = lapBang(cau);
    expect(bang.counts).toEqual([2, 1, 1]);
    expect(cau.map((c) => tenCau(bang.cho.get(c.id)!))).toEqual(["I.1", "I.2", "II.1", "III.1"]);
    expect(tuDapAn(bang, { p1Ans: { 3: 2 }, p2Ans: { 9: [true, null, null, false] }, p3Ans: { 1: "1,5" } }))
      .toEqual({ p1: { 2: 2 }, p2: { 1: [true, null, null, false] }, p3: { 1: ["1", ",", "5", ""] } });
  });
  it("Phần III: tô lệch cột mở lại vẫn đúng cột, chấm như số liền", () => {
    for (const cot of [["1", "", "2", ""], ["", "", "", "7"], ["-", "1", ",", "5"], ["", "", "", ""]]) expect(luuThanhO(oThanhLuu(cot))).toEqual(cot);
    expect(normalizeAnswer(oThanhLuu(["", "", "4", "2"]))).toBe("42");
    expect(oThanhLuu(["", "", "", ""])).toBe("");
  });
  it("chỉ mở thi giấy khi đề vừa phiếu", () => {
    const q = (type: string, them = {}) => ({ id: 1, type, questionText: "", options: type === "short_answer" ? undefined : ["", "", "", ""], correctAnswer: null, explanation: "", ...them }) as ParsedQuestion;
    const nhieu = (n: number, type: string) => Array.from({ length: n }, () => q(type));
    expect(fitsPaper([...nhieu(12, "multiple_choice"), ...nhieu(4, "true_false"), ...nhieu(6, "short_answer")])).toBe(true);
    expect(fitsPaper(nhieu(41, "multiple_choice"))).toBe(false);
    expect(fitsPaper([])).toBe(false);
    expect(fitsPaper([q("multiple_choice"), q("essay")])).toBe(false);
    expect(fitsPaper([q("multiple_choice", { options: ["a", "b", "c"] })])).toBe(false);
    expect(fitsPaper(Array.from({ length: 4 }, () => q("short_answer", { tikzCode: "x" })))).toBe(false);
    expect(fitsPaper(Array.from({ length: 4 }, () => q("short_answer", { tikzCode: "x", tikzImageUrl: "/a.svg" })))).toBe(true);
    // Mọi cấu trúc trong giới hạn đều có một mẫu chứa được.
    expect(chonMau(M, [...PAPER_CAPACITY])).toBe("a4");
  });
  it("đề cũ để học sinh chọn; đề giáo viên quy định thì lựa chọn của em bị bỏ qua", () => {
    expect([undefined, "x", "choice", "off", "copy", "self_fill"].map(normalizePaperMode)).toEqual(["choice", "choice", "choice", "off", "copy", "self_fill"]);
    expect([null, "copy", "self"].map((w) => resolvePaperStyle("choice", true, w as "copy" | "self" | null))).toEqual([null, "copy", "self"]);
    expect(resolvePaperStyle("self_fill", true, "copy")).toBe("self");
    expect(resolvePaperStyle("copy", true, null)).toBe("copy");
    expect(resolvePaperStyle("off", true, "self")).toBeNull();
    expect(resolvePaperStyle("self_fill", false, "self")).toBeNull();
  });
});

describe("kho nháp", () => {
  it("nhận nháp khi đang làm và ngay sau khi nộp, rồi khóa; dọn sau 30 ngày", () => {
    const phut = 60_000, now = 1e12;
    expect(acceptsInk("IN_PROGRESS", null, now)).toBe(true);
    expect(acceptsInk("COMPLETED", now - 5 * phut, now)).toBe(true);
    expect(acceptsInk("COMPLETED", now - 31 * phut, now)).toBe(false);
    expect(acceptsInk("COMPLETED", null, now)).toBe(false);
    expect(inkExpired(now - 29 * 1440 * phut, now)).toBe(false);
    expect(inkExpired(now - 31 * 1440 * phut, now)).toBe(true);
    expect(inkObjectKey("../a/b")).toBe("paper-ink/..%2Fa%2Fb.json");
  });
});

describe("vuốt cuộn bắt đầu ngay trên chữ A/B/C/D", () => {
  const vong = (rx: number, ry: number, tu: number) => Array.from({ length: 24 }, (_, k) => [rx * Math.cos(tu + k * 0.28), ry * Math.sin(tu + k * 0.28)] as Pt);
  it("vuốt dọc là cuộn", () => {
    expect(laVuotDoc(Array.from({ length: 10 }, (_, k) => [k * 0.6, -k * 6] as Pt))).toBe(true);
  });
  it("khoanh tròn hay bầu dục cao, bắt đầu ở đâu cũng không bị nhầm là cuộn", () => {
    for (const [rx, ry] of [[17, 15], [12, 24], [20, 20]]) for (const tu of [0, 1.57, 3.14, 4.71]) {
      const v = vong(rx, ry, tu);
      for (let n = 2; n <= v.length; n++) expect(laVuotDoc(v.slice(0, n))).toBe(false);
    }
  });
});
