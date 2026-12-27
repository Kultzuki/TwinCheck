import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateWatchdog, WATCHDOG_RULE_VERSION } from "../app/src/lib/watchdog.ts";
import {
  listEventsForCase,
  recordDecision,
  resetDbCacheForTests,
  runAndRecordWatchdogCheck,
} from "../app/src/lib/db.ts";
import type { CaseDetail, ReviewEvent, WatchdogRule } from "../app/src/lib/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CASES_DIR = path.join(ROOT, "app", "public", "data", "cases");

function daysBetween(startIso: string, endIso: string): number {
  const a = Date.parse(`${startIso}T00:00:00Z`);
  const b = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function chooseProspectiveDismissReason(c: CaseDetail): string {
  const s0 = c.timeline[0]!;
  if (s0.checks.river.status === "not_forest_before") {
    return c.water_m !== null && c.water_m < 100 ? "river_or_sandbar" : "previously_nonforest";
  }
  if (s0.checks.cloud.status === "no_view") return "cloud_or_shadow";
  if (s0.checks.season.status === "shared_change") return "seasonal_change";
  if (s0.reading === "possible_loss") return "no_persistent_loss";
  return "other_dismiss";
}

function chooseProspectiveHoldReason(c: CaseDetail): string | null {
  const s0 = c.timeline[0]!;
  if (s0.reading !== "not_enough_evidence" && s0.reading !== "possible_loss") {
    return null;
  }
  if (s0.checks.cloud.status === "no_view") return "insufficient_imagery";
  if (s0.twins_used < 5) return "insufficient_twins";
  return "single_observation_only";
}

function makeSyntheticDecision(
  c: CaseDetail,
  action: "dismiss" | "hold",
  reasonCode: string
): { event: ReviewEvent; rule: WatchdogRule } {
  const s0 = c.timeline[0]!;
  const rule: WatchdogRule = {
    reason_code: reasonCode,
    expected_outcome:
      action === "hold"
        ? "Re-evaluate once sufficient clear imagery or confirming passes arrive."
        : "Future clear satellite observations should remain consistent with this dismissal.",
    check_after_date: null,
    baseline_reading: s0.reading,
    baseline_as_of: s0.as_of,
    reopen_trigger_hint: "Reopen if new usable satellite evidence contradicts this decision.",
    rule_version: WATCHDOG_RULE_VERSION,
  };
  const event: ReviewEvent = {
    id: 1,
    event_uuid: `sim-${action}-${c.id}`,
    case_id: c.id,
    event_type: action === "hold" ? "decision_hold" : "decision_dismiss",
    reviewer_id: "Hypothetical-Replay",
    created_at: `${s0.as_of}T12:00:00.000Z`,
    evidence_as_of: s0.as_of,
    decision_action: action,
    reason_code: reasonCode,
    reason_label: reasonCode,
    note: "Hypothetical prospective baseline decision for offline Watchdog replay evaluation.",
    evidence_refs: [],
    annotation_ids: [],
    expected_outcome: rule.expected_outcome,
    watchdog_rule: rule,
    next_review_date: null,
    prev_event_hash: null,
    event_hash: null,
  };
  return { event, rule };
}

function replayScenario(c: CaseDetail, action: "dismiss" | "hold", reasonCode: string) {
  const { event, rule } = makeSyntheticDecision(c, action, reasonCode);
  const baselineDate = rule.baseline_as_of;
  const postSteps = c.timeline.filter((s) => s.as_of > baselineDate);

  let reopenDate: string | null = null;
  let reopenEval: ReturnType<typeof evaluateWatchdog> | null = null;
  let cloudyFalseReopens = 0;
  let firstContradictoryDate: string | null = null;
  let lastEval = evaluateWatchdog({
    caseData: c,
    decisionEvent: event,
    watchdogRule: rule,
    evaluationAsOf: baselineDate,
  });

  for (const step of postSteps) {
    const res = evaluateWatchdog({
      caseData: c,
      decisionEvent: event,
      watchdogRule: rule,
      evaluationAsOf: step.as_of,
    });
    lastEval = res;

    if (
      !firstContradictoryDate &&
      ((action === "dismiss" && step.reading === "loss_supported") ||
        (action === "hold" &&
          (step.reading === "loss_supported" ||
            step.reading === "no_loss_seen" ||
            step.reading === "shared_change" ||
            step.reading === "not_forest_before" ||
            (step.checks.cloud.status === "enough_views" && step.twins_used >= 5))))
    ) {
      firstContradictoryDate = step.as_of;
    }

    if (
      res.should_reopen &&
      res.new_usable_optical_dates.length === 0 &&
      res.new_radar_dates.length === 0
    ) {
      cloudyFalseReopens += 1;
    }

    if (!reopenDate && res.should_reopen) {
      reopenDate = step.as_of;
      reopenEval = res;
    }
  }

  const finalEval = reopenEval ?? lastEval;
  const finalReading = c.final.reading;

  return {
    case_id: c.id,
    role: c.role,
    story: c.story,
    action,
    baseline_date: baselineDate,
    baseline_reading: rule.baseline_reading,
    original_reason: reasonCode,
    final_archived_reading: finalReading,
    new_evidence_date: reopenDate ?? finalEval.triggering_date ?? c.defaults.as_of,
    eligible_optical_count: finalEval.new_usable_optical_dates.length,
    eligible_radar_count: finalEval.new_radar_dates.length,
    cloudy_excluded_count: finalEval.new_cloudy_optical_dates.length,
    evaluation_result: finalEval.outcome,
    reopened: Boolean(reopenDate),
    reopen_date: reopenDate,
    days_decision_to_reopen: reopenDate ? daysBetween(baselineDate, reopenDate) : null,
    days_evidence_to_reopen:
      reopenDate && firstContradictoryDate
        ? Math.max(0, daysBetween(firstContradictoryDate, reopenDate))
        : null,
    cloudy_false_reopens: cloudyFalseReopens,
    explanation: finalEval.plain_summary,
  };
}

function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function measureDuplicateReopenRate(cases: CaseDetail[], dismissRows: ReturnType<typeof replayScenario>[]) {
  // Exercise actual SQLite deduplication against an isolated temporary database
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "twincheck-wd-eval-"));
  const origNorm = process.env.TWINCHECK_DB_PATH;
  const origDemo = process.env.TWINCHECK_DEMO_DB_PATH;
  process.env.TWINCHECK_DB_PATH = path.join(tmpDir, "eval.db");
  process.env.TWINCHECK_DEMO_DB_PATH = path.join(tmpDir, "eval.demo.db");
  resetDbCacheForTests();

  const caseById = new Map(cases.map((c) => [c.id, c]));
  let repeatedCheckAttempts = 0;
  let duplicateReopenEvents = 0;
  let reopenedCasesTested = 0;

  try {
    for (const row of dismissRows) {
      if (!row.reopened || !row.reopen_date) continue;
      const c = caseById.get(row.case_id);
      if (!c) continue;
      reopenedCasesTested += 1;
      const { rule } = makeSyntheticDecision(c, "dismiss", row.original_reason);
      recordDecision(
        {
          case_id: c.id,
          action: "dismiss",
          reason_code: row.original_reason,
          reason_label: row.original_reason,
          note: "Hypothetical replay decision for duplicate-reopen DB check.",
          reviewer_id: "Hypothetical-Replay",
          evidence_as_of: row.baseline_date,
          evidence_refs: [],
          annotation_ids: [],
          expected_outcome: rule.expected_outcome,
          watchdog_rule: rule,
          next_review_date: null,
        },
        "normal"
      );

      // 1st check at reopen date -> should create 1 reopen event
      runAndRecordWatchdogCheck({ caseData: c, evaluationAsOf: row.reopen_date }, "normal");

      // Repeated checks: same reopen date again + final archive date (if later)
      const repeatDates = [row.reopen_date];
      if (c.defaults.as_of > row.reopen_date) repeatDates.push(c.defaults.as_of);

      for (const rd of repeatDates) {
        repeatedCheckAttempts += 1;
        runAndRecordWatchdogCheck({ caseData: c, evaluationAsOf: rd }, "normal");
      }

      const reopenEvents = listEventsForCase(c.id, "normal").filter(
        (e) => e.event_type === "case_reopened"
      );
      if (reopenEvents.length > 1) {
        duplicateReopenEvents += reopenEvents.length - 1;
      }
    }
  } finally {
    resetDbCacheForTests();
    if (origNorm === undefined) delete process.env.TWINCHECK_DB_PATH;
    else process.env.TWINCHECK_DB_PATH = origNorm;
    if (origDemo === undefined) delete process.env.TWINCHECK_DEMO_DB_PATH;
    else process.env.TWINCHECK_DEMO_DB_PATH = origDemo;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return {
    reopened_cases_tested: reopenedCasesTested,
    repeated_check_attempts: repeatedCheckAttempts,
    duplicate_reopen_events: duplicateReopenEvents,
    duplicate_reopen_rate:
      repeatedCheckAttempts > 0
        ? Number((duplicateReopenEvents / repeatedCheckAttempts).toFixed(4))
        : 0,
  };
}

function main() {
  const caseDirs = fs
    .readdirSync(CASES_DIR)
    .filter((d) => /^MDD-\d{4}$/.test(d))
    .sort();

  const cases: CaseDetail[] = caseDirs.map((d) =>
    JSON.parse(fs.readFileSync(path.join(CASES_DIR, d, "case.json"), "utf-8"))
  );

  const dismissRows = cases.map((c) =>
    replayScenario(c, "dismiss", chooseProspectiveDismissReason(c))
  );
  const holdRows = cases
    .map((c) => {
      const reason = chooseProspectiveHoldReason(c);
      return reason ? replayScenario(c, "hold", reason) : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  const dedupMeasurement = measureDuplicateReopenRate(cases, dismissRows);

  const summarizeDismiss = (rows: typeof dismissRows, includeMeasuredDedup = false) => {
    const reopened = rows.filter((r) => r.reopened);
    const recoveredLoss = reopened.filter((r) => r.final_archived_reading === "loss_supported");
    const unnecessaryReopen = reopened.filter((r) =>
      ["no_loss_seen", "shared_change", "not_forest_before"].includes(r.final_archived_reading)
    );
    const missedLoss = rows.filter(
      (r) => !r.reopened && r.final_archived_reading === "loss_supported"
    );
    const inconclusive = rows.filter((r) => r.final_archived_reading === "not_enough_evidence");
    const cloudyFalseReopens = rows.reduce((acc, r) => acc + r.cloudy_false_reopens, 0);
    const daysToReopen = reopened
      .map((r) => r.days_decision_to_reopen)
      .filter((n): n is number => n !== null);
    const daysFromEvidence = reopened
      .map((r) => r.days_evidence_to_reopen)
      .filter((n): n is number => n !== null);

    return {
      total_hypothetical_dismissals: rows.length,
      total_reopened: reopened.length,
      potentially_incorrect_dismissals_recovered: recoveredLoss.length,
      total_loss_supported_cases: rows.filter((r) => r.final_archived_reading === "loss_supported")
        .length,
      unchanged_or_nonloss_unnecessarily_reopened: unnecessaryReopen.length,
      cases_remaining_inconclusive: inconclusive.length,
      missed_questionable_dismissals: missedLoss.length,
      missed_case_ids: missedLoss.map((r) => r.case_id),
      cloudy_only_reopens: cloudyFalseReopens,
      ...(includeMeasuredDedup
        ? {
            duplicate_reopen_rate: dedupMeasurement.duplicate_reopen_rate,
            duplicate_reopen_events: dedupMeasurement.duplicate_reopen_events,
            duplicate_reopen_attempts: dedupMeasurement.repeated_check_attempts,
          }
        : {}),
      median_days_decision_to_reopen: median(daysToReopen),
      median_days_contradictory_evidence_to_reopen: median(daysFromEvidence),
    };
  };

  const summarizeHold = (rows: typeof holdRows) => {
    const reopened = rows.filter((r) => r.reopened);
    const stillInconclusive = rows.filter((r) => !r.reopened);
    const daysToReopen = reopened
      .map((r) => r.days_decision_to_reopen)
      .filter((n): n is number => n !== null);
    return {
      total_hypothetical_holds: rows.length,
      holds_returned_for_new_evidence: reopened.length,
      holds_remaining_inconclusive: stillInconclusive.length,
      cloudy_only_reopens: rows.reduce((acc, r) => acc + r.cloudy_false_reopens, 0),
      median_days_hold_to_wakeup: median(daysToReopen),
    };
  };

  const byDismissReason: Record<string, ReturnType<typeof summarizeDismiss>> = {};
  for (const r of dismissRows) {
    const key = r.original_reason;
    if (!byDismissReason[key]) {
      byDismissReason[key] = summarizeDismiss(
        dismissRows.filter((x) => x.original_reason === key)
      );
    }
  }

  const byHoldReason: Record<string, ReturnType<typeof summarizeHold>> = {};
  for (const r of holdRows) {
    const key = r.original_reason;
    if (!byHoldReason[key]) {
      byHoldReason[key] = summarizeHold(holdRows.filter((x) => x.original_reason === key));
    }
  }

  const output = {
    schema: "twincheck.watchdog_evaluation/1",
    generated_at: new Date().toISOString(),
    rule_version: WATCHDOG_RULE_VERSION,
    methodology: {
      type: "Retrospective hypothetical workflow replay (not genuine historical human decisions, and not a statistically independent validation of Watchdog accuracy).",
      baseline_selection:
        "Strictly prospective: each case's earliest available timeline date (first usable outline date). Later outcomes were never used to choose baseline dates or tune rules.",
      dismissal_assignment:
        "Assigned strictly from baseline-day evidence: not_forest_before -> river_or_sandbar/previously_nonforest; cloud no_view -> cloud_or_shadow; shared_change -> seasonal_change; possible_loss -> no_persistent_loss; otherwise other_dismiss.",
      hold_assignment:
        "Applied to all cases starting with not_enough_evidence or possible_loss: cloud no_view -> insufficient_imagery; twins < 5 -> insufficient_twins; otherwise single_observation_only.",
      scoring_reference:
        "Scored against each case's final archived evidence engine reading on 2025-10-31 (never passed as an input to Watchdog). Kept completely separate from Phase 3 blind benchmark results.",
      limitations: [
        "Uses hypothetical prospective dismissal/hold decisions rather than real historical reviewer records.",
        "The 29 operational cases were curated to cover diverse alert scenarios in Madre de Dios; curated demo cases (10) and backup cases (19) are reported separately.",
        "Final archived engine readings are used as the scoring proxy rather than field ground truth.",
      ],
    },
    dismissal_summary_all_29: summarizeDismiss(dismissRows, true),
    dismissal_summary_demo_10: summarizeDismiss(dismissRows.filter((r) => r.role === "demo")),
    dismissal_summary_backup_19: summarizeDismiss(dismissRows.filter((r) => r.role === "backup")),
    db_deduplication_check: dedupMeasurement,
    dismissal_by_reason: byDismissReason,
    hold_summary_all: summarizeHold(holdRows),
    hold_by_reason: byHoldReason,
    cases_dismissal_table: dismissRows,
    cases_hold_table: holdRows,
  };

  const outPaths = [
    path.join(ROOT, "data", "engine", "watchdog_eval.json"),
    path.join(ROOT, "app", "public", "data", "watchdog_eval.json"),
  ];
  for (const p of outPaths) {
    fs.writeFileSync(p, JSON.stringify(output, null, 2) + "\n", "utf-8");
  }

  console.log("Watchdog offline evaluation complete.");
  console.log("All 29 hypothetical dismissals:", JSON.stringify(output.dismissal_summary_all_29, null, 2));
  console.log("Demo 10 hypothetical dismissals:", JSON.stringify(output.dismissal_summary_demo_10, null, 2));
  console.log("Backup 19 hypothetical dismissals:", JSON.stringify(output.dismissal_summary_backup_19, null, 2));
  console.log("All hypothetical holds:", JSON.stringify(output.hold_summary_all, null, 2));
}

main();
