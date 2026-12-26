import { NextResponse } from "next/server";
import { loadCasesManifest } from "@/lib/data-loader";
import { defaultCaseWorkflowState, getAllCaseStates } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const manifest = loadCasesManifest();
    const states = getAllCaseStates();
    const cases = manifest.cases.map((c) => ({
      ...c,
      workflow: states[c.id] ?? defaultCaseWorkflowState(c.id),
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
