import { NextResponse } from "next/server";
import { loadValidationBundle } from "@/lib/data-loader";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(loadValidationBundle());
  } catch (err) {
    console.error("GET /api/validation error:", err);
    return NextResponse.json({ error: "Failed to load validation metrics." }, { status: 500 });
  }
}
