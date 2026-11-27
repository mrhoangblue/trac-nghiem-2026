import { NextRequest, NextResponse } from "next/server";
import { buildParentReport } from "@/lib/parentReport";

export const runtime = "nodejs";

/** Công khai theo token (phụ huynh không có tài khoản). Sai, hết hạn hay thu hồi đều trả cùng một lỗi. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const report = await buildParentReport(token);
    if (!report) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ report }, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
  } catch (error) {
    console.error("GET parent report failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}
