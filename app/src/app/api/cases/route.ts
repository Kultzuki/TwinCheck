import { NextResponse } from "next/server";
import { loadCasesManifest } from "@/lib/data-loader";
import { defaultCaseWorkflowState, getAllCaseStates } from "@/lib/db";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { workspace, error } = resolveWorkspaceFromRequest(req);
  if (error) {
    return NextResponse.json({ error }, { status: 400 });
  }
  try {
    const manifest = loadCasesManifest();
    const states = getAllCaseStates(workspace);
    const cases = manifest.cases.map((c) => ({
      ...c,
      workflow: states[c.id] ?? defaultCaseWorkflowState(c.id),
    }));
    return NextResponse.json({
      workspace,
      ...manifest,
      cases,
    });
  } catch (err) {
    console.error("GET /api/cases error:", err);
    return NextResponse.json({ error: "Failed to load cases manifest." }, { status: 500 });
  }
}
