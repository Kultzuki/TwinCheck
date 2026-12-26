import { NextResponse } from "next/server";
import { loadCasesManifest } from "@/lib/data-loader";
import { getAllCaseStates } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const manifest = loadCasesManifest();
    const states = getAllCaseStates();
    const cases = manifest.cases.map((c) => ({
      ...c,
      workflow: states[c.id] ?? {
        case_id: c.id,
        status: "pending",
        latest_decision: null,
        next_review_date: null,
        updated_at: null,
        event_count: 0,
        annotation_count: 0,
      },
    }));
    return NextResponse.json({
      ...manifest,
      cases,
    });
  } catch (err) {
    console.error("GET /api/cases error:", err);
    return NextResponse.json({ error: "Failed to load cases manifest." }, { status: 500 });
  }
}
