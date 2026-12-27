import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { runAndRecordWatchdogCheck } from "@/lib/db";
import { isValidIsoCalendarDate } from "@/lib/validation";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { workspace, error: wsError } = resolveWorkspaceFromRequest(req);
  if (wsError) {
    return NextResponse.json({ error: wsError }, { status: 400 });
  }
  const { id } = await context.params;
  const detail = loadCaseDetail(id);
  if (!detail) {
    return NextResponse.json({ error: `Case ${id} not found.` }, { status: 404 });
  }

  let body: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.trim()) {
      body = JSON.parse(text) as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawDate = body.evaluation_as_of ?? detail.defaults.as_of;
  const evaluationAsOf = String(rawDate).trim();
  if (!isValidIsoCalendarDate(evaluationAsOf)) {
    return NextResponse.json(
      { error: "evaluation_as_of must be a valid YYYY-MM-DD calendar date." },
      { status: 400 }
    );
  }

  // Clamp evaluation date to archived timeline bounds so no out-of-range dates are fabricated
  const minDate = detail.timeline[0]?.as_of ?? detail.first_date;
  const maxDate = detail.defaults.as_of;
  if (evaluationAsOf < minDate || evaluationAsOf > maxDate) {
    return NextResponse.json(
      {
        error: `evaluation_as_of must fall within the archived evidence window (${minDate} to ${maxDate}).`,
      },
      { status: 400 }
    );
  }

  const triggeredBy =
    typeof body.triggered_by === "string" ? body.triggered_by.trim().slice(0, 60) : undefined;
  const expectedDecisionUuid =
    typeof body.expected_decision_uuid === "string" && body.expected_decision_uuid.trim()
      ? body.expected_decision_uuid.trim()
      : undefined;

  // Authoritative server-side evaluation using stored DB decision + local case artifacts
  const result = runAndRecordWatchdogCheck(
    {
      caseData: detail,
      evaluationAsOf,
      expectedDecisionUuid,
      triggeredBy,
    },
    workspace
  );

  return NextResponse.json({ workspace, ...result }, { status: result.eligible ? 200 : 409 });
}
