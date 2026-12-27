import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getCaseState, listEventsForCase } from "@/lib/db";
import { evaluateWatchdog, getNextReplayTargets, WATCHDOG_RULE_VERSION } from "@/lib/watchdog";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";
import type { WatchdogRule } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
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

  const url = new URL(req.url);
  const asOfParam = url.searchParams.get("as_of");
  const evaluationAsOf =
    asOfParam && /^\d{4}-\d{2}-\d{2}$/.test(asOfParam)
      ? asOfParam
      : detail.defaults.as_of;

  const events = listEventsForCase(id, workspace);
  const workflow = getCaseState(id, workspace);
  const latestDecision = workflow.latest_decision;

  let preview = null;
  if (
    latestDecision &&
    (latestDecision.decision_action === "dismiss" || latestDecision.decision_action === "hold")
  ) {
    const rule: WatchdogRule = latestDecision.watchdog_rule ?? {
      reason_code: latestDecision.reason_code ?? "other_dismiss",
      expected_outcome:
        latestDecision.expected_outcome ??
        "Future clear satellite observations should remain consistent with the original decision.",
      check_after_date: latestDecision.next_review_date,
      baseline_reading: "not_enough_evidence",
      baseline_as_of: latestDecision.evidence_as_of,
      reopen_trigger_hint: "Reopen if new usable satellite evidence contradicts this decision.",
    };
    preview = evaluateWatchdog({
      caseData: detail,
      decisionEvent: latestDecision,
      watchdogRule: rule,
      evaluationAsOf,
    });
  }

  const watchdogHistory = events.filter(
    (e) =>
      e.event_type === "watchdog_checked" ||
      e.event_type === "watchdog_no_usable_evidence" ||
      e.event_type === "watchdog_evidence_updated" ||
      e.event_type === "case_reopened"
  );

  return NextResponse.json({
    case_id: id,
    rule_version: WATCHDOG_RULE_VERSION,
    workflow,
    preview_as_of: evaluationAsOf,
    preview,
    next_replay_targets: getNextReplayTargets(detail, evaluationAsOf),
    watchdog_history: watchdogHistory,
  });
}
