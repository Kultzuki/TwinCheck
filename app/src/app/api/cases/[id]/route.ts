import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getCaseState, listAnnotationsForCase, listEventsForCase } from "@/lib/db";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { workspace, error } = resolveWorkspaceFromRequest(req);
  if (error) {
    return NextResponse.json({ error }, { status: 400 });
  }
  const { id } = await context.params;
  const detail = loadCaseDetail(id);
  if (!detail) {
    return NextResponse.json({ error: `Case ${id} not found.` }, { status: 404 });
  }
  const events = listEventsForCase(id, workspace);
  const annotations = listAnnotationsForCase(id, workspace);
  const workflow = getCaseState(id, workspace);

  return NextResponse.json({
    workspace,
    case: detail,
    workflow,
    events,
    annotations,
  });
}
