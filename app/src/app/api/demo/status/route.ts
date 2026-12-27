import { NextResponse } from "next/server";
import { getDemoWorkspaceStats } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const stats = getDemoWorkspaceStats();
    return NextResponse.json(stats, { status: 200 });
  } catch (err) {
    console.error("GET /api/demo/status error:", err);
    return NextResponse.json(
      { error: "Could not read demonstration workspace status." },
      { status: 500 }
    );
  }
}
