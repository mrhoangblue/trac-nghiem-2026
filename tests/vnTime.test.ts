import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatVnDateTime } from "@/utils/vnTime";

describe("formatVnDateTime", () => {
  const original = process.env.TZ;
  // Máy chủ Vercel chạy giờ quốc tế.
  beforeEach(() => { process.env.TZ = "UTC"; });
  afterEach(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });

  it("in giờ Việt Nam dù máy chủ chạy giờ quốc tế", () => {
    const text = formatVnDateTime(new Date("2026-10-16T17:09:00Z"));
    expect(text).toContain("00:09");
    expect(text).toContain("17/10/26");
  });
});
