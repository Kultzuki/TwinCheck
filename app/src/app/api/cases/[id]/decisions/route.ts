import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getCaseState, listAnnotationsForCase, listEventsForCase, recordDecision } from "@/lib/db";
import { getReasonsForAction } from "@/lib/review-schema";
import { validateDecisionCheckpointBindings } from "@/lib/validation";
import { WATCHDOG_RULE_VERSION } from "@/lib/watchdog";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";
import type { DecisionAction, WatchdogRule } from "@/lib/types";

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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const action = body.action as DecisionAction;
  if (!["escalate", "dismiss", "hold"].includes(action)) {
    return NextResponse.json({ error: "Action must be escalate, dismiss, or hold." }, { status: 400 });
  }

  const reasonCode = String(body.reason_code ?? "").trim();
  const reasons = getReasonsForAction(action);
  const matchedReason = reasons.find((r) => r.code === reasonCode);
  if (!matchedReason) {
    return NextResponse.json({ error: "Please select a valid structured reason." }, { status: 400 });
  }

  const note = String(body.note ?? "").trim();
  if (note.length < 10) {
    return NextResponse.json(
      { error: "Please enter a meaningful explanation (at least 10 characters)." },
      { status: 400 }
    );
  }

  const reviewerId = String(body.reviewer_id ?? "").trim() || "Reviewer-1";
  const evidenceAsOf = String(body.evidence_as_of ?? detail.defaults.as_of).trim();

  const expectedOutcome =
    body.expected_outcome !== undefined && body.expected_outcome !== null
      ? String(body.expected_outcome).trim() || null
      : null;

  if ((action === "dismiss" || action === "hold") && (!expectedOutcome || expectedOutcome.length < 8)) {
    return NextResponse.json(
      {
        error:
          "Dismissals and holds require a testable expected future outcome so Watchdog can check new satellite evidence.",
      },
      { status: 400 }
    );
  }

  const rawNextReview =
    body.next_review_date !== undefined && body.next_review_date !== null
      ? String(body.next_review_date).trim()
      : "";
  const nextReviewDate = rawNextReview ? rawNextReview : null;

  const evidenceRefs = Array.isArray(body.evidence_refs)
    ? Array.from(new Set(body.evidence_refs.map((v) => String(v)))).slice(0, 30)
    : [];
  const annotationIds = Array.isArray(body.annotation_ids)
    ? Array.from(new Set(body.annotation_ids.map((v) => String(v)))).slice(0, 50)
    : [];

  const existingAnnotations = listAnnotationsForCase(id, workspace);
  const validation = validateDecisionCheckpointBindings({
    detail,
    evidenceAsOf,
    nextReviewDate,
    evidenceRefs,
    annotationIds,
    caseAnnotations: existingAnnotations,
  });
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const stepAtDate = validation.step;

  const watchdogRule: WatchdogRule | null =
    action === "dismiss" || action === "hold"
      ? {
          reason_code: matchedReason.code,
          expected_outcome: expectedOutcome!,
          check_after_date: nextReviewDate,
          baseline_reading: stepAtDate.reading,
          baseline_as_of: evidenceAsOf,
          reopen_trigger_hint:
            matchedReason.reopenTriggerHint ??
            "Reopen if new usable satellite evidence contradicts this decision.",
          rule_version: WATCHDOG_RULE_VERSION,
        }
      : null;

  const event = recordDecision(
    {
      case_id: id,
      action,
      reason_code: matchedReason.code,
      reason_label: matchedReason.label,
      note,
      reviewer_id: reviewerId,
      evidence_as_of: evidenceAsOf,
      evidence_refs: evidenceRefs,
      annotation_ids: annotationIds,
      expected_outcome: expectedOutcome,
      watchdog_rule: watchdogRule,
      next_review_date: nextReviewDate,
    },
    workspace
  );

  const events = listEventsForCase(id, workspace);
  const workflow = getCaseState(id, workspace);

  return NextResponse.json({ workspace, event, events, workflow }, { status: 201 });
}
