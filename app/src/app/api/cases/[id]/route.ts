import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getAllCaseStates, listAnnotationsForCase, listEventsForCase } from "@/lib/db";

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
  const allStates = getAllCaseStates();
  const workflow = allStates[id] ?? {
    case_id: id,
    status: "pending",
    latest_decision: null,
    next_review_date: null,
    updated_at: null,
    event_count: 0,
    annotation_count: 0,
  };

  return NextResponse.json({
    case: detail,
    workflow,
    events,
    annotations,
  });
}
