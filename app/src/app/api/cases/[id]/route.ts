import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getCaseState, listAnnotationsForCase, listEventsForCase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const detail = loadCaseDetail(id);
  if (!detail) {
    return NextResponse.json({ error: `Case ${id} not found.` }, { status: 404 });
  }
  const events = listEventsForCase(id);
  const annotations = listAnnotationsForCase(id);
  const workflow = getCaseState(id);

  return NextResponse.json({
    case: detail,
    workflow,
    events,
    annotations,
  });
}
