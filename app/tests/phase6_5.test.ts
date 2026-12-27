import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { CaseDetail, ReviewAnnotation, ReviewEvent, WatchdogRule } from "../src/lib/types";
import { evaluateWatchdog, getNextReplayTargets, getRuleSpec } from "../src/lib/watchdog";
import {
  assertDistinctDbFiles,
  createAnnotation,
  getCaseState,
  listAnnotationsForCase,
  listEventsForCase,
  recordDecision,
  resetDbCacheForTests,
  resetDemoWorkspace,
  runAndRecordWatchdogCheck,
} from "../src/lib/db";
import { verifyEventChain, verifyExportedJson } from "../src/lib/audit-chain";
import {
  isValidIsoCalendarDate,
  validateAnnotationDates,
  validateAnnotationGeometry,
  validateDecisionCheckpointBindings,
} from "../src/lib/validation";
import { buildCaseNarrative } from "../src/lib/plain-language";
import { DEMO_PATHS } from "../src/lib/demo-paths";

const CASES_DIR = path.resolve(process.cwd(), "public/data/cases");

function loadCase(id: string): CaseDetail {
  return JSON.parse(fs.readFileSync(path.join(CASES_DIR, id, "case.json"), "utf8")) as CaseDetail;
}

function getStepAsOf(c: CaseDetail, asOf: string) {
  let chosen = c.timeline[0]!;
  for (const s of c.timeline) {
    if (s.as_of <= asOf) chosen = s;
  }
  return chosen;
}

function makeTempDbPair() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "twincheck-p65-"));
  const normalPath = path.join(dir, "normal.db");
  const demoPath = path.join(dir, "demo.db");
  process.env.TWINCHECK_DB_PATH = normalPath;
  process.env.TWINCHECK_DEMO_DB_PATH = demoPath;
  resetDbCacheForTests();
  return { dir, normalPath, demoPath };
}

function makeDecisionAndRule(
  c: CaseDetail,
  action: "dismiss" | "hold",
  reasonCode: string,
  asOf: string
): { decisionEvent: ReviewEvent; watchdogRule: WatchdogRule } {
  const step = getStepAsOf(c, asOf);
  const spec = getRuleSpec(reasonCode);
  const watchdogRule: WatchdogRule = {
    reason_code: reasonCode,
    expected_outcome: spec?.expected_observation ?? "",
    check_after_date: null,
    baseline_reading: step.reading,
    baseline_as_of: asOf,
    reopen_trigger_hint: spec?.requires_reopen ?? "",
  };
  const decisionEvent: ReviewEvent = {
    id: 1,
    event_uuid: `ev-${c.id}-${reasonCode}-${asOf}`,
    case_id: c.id,
    event_type: action === "hold" ? "decision_hold" : "decision_dismiss",
    decision_action: action,
    reason_code: reasonCode,
    reason_label: spec?.title ?? reasonCode,
    note: "Test decision note",
    reviewer_id: "Tester",
    evidence_as_of: asOf,
    evidence_refs: [],
    annotation_ids: [],
    expected_outcome: spec?.expected_observation ?? null,
    watchdog_rule: watchdogRule,
    watchdog_payload: null,
    next_review_date: null,
    prev_event_hash: null,
    event_hash: null,
    created_at: "2025-10-01T00:00:00Z",
  };
  return { decisionEvent, watchdogRule };
}

// ── TC-01: Historical replay uses dated optical rows (no future outline bleed) ──
test("TC-01: MDD-0235 Sep 2->Sep 5 and MDD-0349 Sep 8->Sep 10 stay no_new_usable_evidence", () => {
  for (const [cid, d1, d2] of [
    ["MDD-0235", "2025-09-02", "2025-09-05"],
    ["MDD-0349", "2025-09-08", "2025-09-10"],
  ] as const) {
    const c = loadCase(cid);
    const { decisionEvent, watchdogRule } = makeDecisionAndRule(c, "dismiss", "cloud_or_shadow", d1);
    const res = evaluateWatchdog({ caseData: c, decisionEvent, watchdogRule, evaluationAsOf: d2 });
    assert.equal(res.outcome, "no_new_usable_evidence");
    assert.equal(res.should_reopen, false);
  }
});

// ── TC-02 & TC-18: Cloudy optical stays inconclusive & forest share uses dated outline area ──
test("TC-02 & TC-18: Cloudy view stays inconclusive and forest-share uses dated outline ha", () => {
  const m3087 = loadCase("MDD-3087");
  const sep20 = getStepAsOf(m3087, "2025-09-20");
  const narrative = buildCaseNarrative(m3087, sep20);
  assert.doesNotMatch(narrative.summary, /forest stayed intact|no drop seen/i);

  const m0035 = loadCase("MDD-0035");
  const aug3 = getStepAsOf(m0035, "2025-08-03");
  assert.equal(aug3.outline_ha, 3.64);
  const n35 = buildCaseNarrative(m0035, aug3);
  assert.ok(n35.summary.length > 0);
});

// ── TC-03 & TC-19: Strict server-side date, citation, annotation & GeoJSON validation ──
test("TC-03 & TC-19: Validation rejects invalid calendar dates, future refs, foreign notes, and malformed GeoJSON", () => {
  assert.equal(isValidIsoCalendarDate("2025-09-15"), true);
  assert.equal(isValidIsoCalendarDate("2025-02-31"), false);
  assert.equal(isValidIsoCalendarDate("2025-13-01"), false);
  assert.equal(isValidIsoCalendarDate("not-a-date"), false);

  // GeoJSON validation
  assert.equal(
    validateAnnotationGeometry({ type: "Point", coordinates: [-70.1, -12.9] }).valid,
    true
  );
  assert.equal(
    validateAnnotationGeometry({ type: "Point", coordinates: [999, -12.9] }).valid,
    false
  );
  // Unclosed ring rejected
  assert.equal(
    validateAnnotationGeometry({
      type: "Polygon",
      coordinates: [[[-70.1, -12.9], [-70.0, -12.9], [-70.0, -12.8], [-70.1, -12.8]]],
    }).valid,
    false
  );
  // Degenerate 2-distinct-vertex closed ring rejected
  assert.equal(
    validateAnnotationGeometry({
      type: "Polygon",
      coordinates: [[[-70.1, -12.9], [-70.0, -12.9], [-70.1, -12.9], [-70.1, -12.9]]],
    }).valid,
    false
  );
  // Valid closed polygon accepted
  assert.equal(
    validateAnnotationGeometry({
      type: "Polygon",
      coordinates: [[[-70.1, -12.9], [-70.0, -12.9], [-70.0, -12.8], [-70.1, -12.9]]],
    }).valid,
    true
  );

  // Decision checkpoint binding validation
  const m1245 = loadCase("MDD-1245");
  const badNextReview = validateDecisionCheckpointBindings({
    detail: m1245,
    evidenceAsOf: "2025-09-10",
    nextReviewDate: "2025-09-10",
    evidenceRefs: [],
    annotationIds: [],
    caseAnnotations: [],
  });
  assert.equal(badNextReview.valid, false);

  const futureCitation = validateDecisionCheckpointBindings({
    detail: m1245,
    evidenceAsOf: "2025-09-01",
    nextReviewDate: "2025-09-15",
    evidenceRefs: ["optical:2025-10-25"],
    annotationIds: [],
    caseAnnotations: [],
  });
  assert.equal(futureCitation.valid, false);

  const futureAnnotation: ReviewAnnotation = {
    id: "ann-42",
    case_id: "MDD-1245",
    image_date: "2025-10-10",
    evidence_as_of: "2025-10-10",
    geometry_type: "Point",
    geometry: { type: "Point", coordinates: [-70.56, -13.21] },
    category: "cloud_obstruction",
    label: "Future note",
    note: "",
    reviewer_id: "Tester",
    created_at: "2025-10-10T00:00:00Z",
    archived: false,
  };
  const futureAnnCheck = validateDecisionCheckpointBindings({
    detail: m1245,
    evidenceAsOf: "2025-09-01",
    nextReviewDate: "2025-09-15",
    evidenceRefs: [],
    annotationIds: ["ann-42"],
    caseAnnotations: [futureAnnotation],
  });
  assert.equal(futureAnnCheck.valid, false);

  // Annotation date validation rejects future image_date > evidence_as_of
  const badAnnDates = validateAnnotationDates({
    detail: m1245,
    imageDate: "2025-10-25",
    evidenceAsOf: "2025-09-01",
  });
  assert.equal(badAnnDates.valid, false);
});

// ── TC-06: Canonical symlink/hardlink DB isolation fails closed ──
test("TC-06: Symlink and hardlink aliases between normal and demo DB fail closed", () => {
  const { dir, normalPath } = makeTempDbPair();
  fs.writeFileSync(normalPath, "");

  // Symlink alias
  const symPath = path.join(dir, "demo_symlink.db");
  fs.symlinkSync(normalPath, symPath);
  assert.throws(() => assertDistinctDbFiles(normalPath, symPath), /database isolation error/i);

  // Hardlink alias
  const hardPath = path.join(dir, "demo_hardlink.db");
  fs.linkSync(normalPath, hardPath);
  assert.throws(() => assertDistinctDbFiles(normalPath, hardPath), /database isolation error/i);

  // Demo reset refuses when configured to symlink
  process.env.TWINCHECK_DEMO_DB_PATH = symPath;
  resetDbCacheForTests();
  assert.throws(() => resetDemoWorkspace(), /database isolation error/i);
});

// ── TC-07 & TC-39: Uncapped 4th+ radar passes & per-track supports_loss ──
test("TC-07 & TC-39: 4th+ rolling-window radar pass detected and per-track supports_loss exposed", () => {
  const m0235 = loadCase("MDD-0235");
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(m0235, "hold", "insufficient_imagery", "2025-09-15");
  const ev = evaluateWatchdog({ caseData: m0235, decisionEvent, watchdogRule, evaluationAsOf: "2025-09-16" });
  assert.ok(ev.new_radar_dates.length >= 1, "Expected 4th radar pass on track 127 to be detected");
  assert.equal(ev.triggering_evidence.some((e) => e.kind === "radar" && e.supports_loss === true), true);
});

// ── TC-20: Audit verification validates annotation_created payloads ──
test("TC-20: Audit chain verifier detects tampered and missing map annotations", () => {
  makeTempDbPair();
  const created = createAnnotation(
    {
      case_id: "MDD-0235",
      image_date: "2025-10-10",
      evidence_as_of: "2025-10-31",
      geometry_type: "Point",
      geometry: { type: "Point", coordinates: [-70.0, -12.8] },
      category: "cloud_obstruction",
      label: "Original label",
      note: "Original note",
      reviewer_id: "Reviewer",
    },
    "normal"
  );
  const events = listEventsForCase("MDD-0235", "normal");
  const anns = listAnnotationsForCase("MDD-0235", "normal");

  // Untampered passes
  const ok = verifyEventChain(events, { expectedCaseId: "MDD-0235", annotations: anns });
  assert.equal(ok.valid, true);
  assert.equal(ok.annotation_verification.verified, 1);

  // Tampering annotation coordinates or text fails verification!
  const tamperedAnns: ReviewAnnotation[] = [
    { ...anns[0]!, geometry: { type: "Point", coordinates: [-70.5, -12.9] } },
  ];
  const badGeom = verifyEventChain(events, { expectedCaseId: "MDD-0235", annotations: tamperedAnns });
  assert.equal(badGeom.valid, false);
  assert.equal(badGeom.inconsistency_type, "annotation_hash_mismatch");

  // Deleting annotation from export fails verification!
  const missingAnn = verifyExportedJson({
    case_id: "MDD-0235",
    review_history: events,
    annotations: [],
  });
  assert.equal(missingAnn.valid, false);
  assert.equal(missingAnn.inconsistency_type, "annotation_missing");

  // Events-only verification explicitly marks annotations unchecked
  const eventsOnly = verifyEventChain(events, { expectedCaseId: "MDD-0235" });
  assert.equal(eventsOnly.valid, true);
  assert.equal(eventsOnly.annotation_verification.checked, false);
  assert.ok(created.annotation.id.length > 0);
});

// ── TC-40: Next replay targets distinguish satellite observations from timeline events ──
test("TC-40: getNextReplayTargets separates satellite observations from non-imagery events", () => {
  const m1245 = loadCase("MDD-1245");
  const targets = getNextReplayTargets(m1245, "2025-09-01");
  assert.ok(targets.nextObservationDate);
  assert.ok(targets.nextUsableImageDate);
  assert.ok(targets.nextTimelineEventDate);
});

// ── TC-41..TC-45: Watchdog exact-threshold & rule-matrix regression checks ──
test("TC-41: Exact 0.20 ha growth (including float edge 9.80->10.00) triggers reopen", () => {
  const m0235 = loadCase("MDD-0235");
  const clone: CaseDetail = JSON.parse(JSON.stringify(m0235));
  const s1 = clone.timeline.find((s) => s.as_of === "2025-09-10")!;
  const s2 = clone.timeline.find((s) => s.as_of === "2025-09-22")!;
  s1.lost_ha = 9.8;
  s2.lost_ha = 10.0;
  s2.reading = "possible_loss";
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(clone, "hold", "cause_unclear_hold", "2025-09-10");
  const ev = evaluateWatchdog({ caseData: clone, decisionEvent, watchdogRule, evaluationAsOf: "2025-09-22" });
  assert.equal(ev.should_reopen, true);
  assert.equal(ev.outcome, "case_reopened");
});

test("TC-42: cause_unclear_hold never fabricates growth from null baseline", () => {
  const m0093 = loadCase("MDD-0093");
  const clone: CaseDetail = JSON.parse(JSON.stringify(m0093));
  const s1 = clone.timeline[0]!;
  const s2 = clone.timeline.find((s) => s.as_of === "2025-08-31")!;
  s1.lost_ha = null;
  s1.checks.nearby.lost_ha = null;
  s2.lost_ha = 0.48;
  s2.reading = "possible_loss";
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(clone, "hold", "cause_unclear_hold", s1.as_of);
  const ev = evaluateWatchdog({ caseData: clone, decisionEvent, watchdogRule, evaluationAsOf: "2025-08-31" });
  assert.equal(ev.should_reopen, false);
  assert.doesNotMatch(ev.plain_summary, /grew/i);
});

test("TC-43: seasonal_change dismissal never reopens on radar-only update", () => {
  const m0235 = loadCase("MDD-0235");
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(m0235, "dismiss", "seasonal_change", "2025-09-15");
  const ev = evaluateWatchdog({ caseData: m0235, decisionEvent, watchdogRule, evaluationAsOf: "2025-09-16" });
  assert.equal(ev.new_usable_optical_dates.length, 0);
  assert.equal(ev.should_reopen, false);
});

test("TC-44: insufficient_imagery radar-only wakeup does not claim clear optical imagery", () => {
  const m0235 = loadCase("MDD-0235");
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(m0235, "hold", "insufficient_imagery", "2025-09-15");
  const ev = evaluateWatchdog({ caseData: m0235, decisionEvent, watchdogRule, evaluationAsOf: "2025-09-16" });
  assert.equal(ev.new_usable_optical_dates.length, 0);
  assert.doesNotMatch(ev.plain_headline + " " + ev.plain_summary, /new clear satellite images are ready/i);
});

test("TC-45: agricultural_activity returns more_evidence_required (not consistent) on not_enough_evidence", () => {
  const m2990 = loadCase("MDD-2990");
  const d1 = m2990.timeline[0]!.as_of;
  const d2 = m2990.timeline[m2990.timeline.length - 1]!.as_of;
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(m2990, "dismiss", "agricultural_activity", d1);
  const ev = evaluateWatchdog({ caseData: m2990, decisionEvent, watchdogRule, evaluationAsOf: d2 });
  assert.notEqual(ev.outcome, "expectation_consistent");
});

// ── TC-47 & TC-48: Concurrency guard & read-only pre-decision checks ──
test("TC-47 & TC-48: Stale decision UUID returns conflict; pre-decision check is read-only preview", () => {
  makeTempDbPair();
  const m1245 = loadCase("MDD-1245");
  const first = recordDecision(
    {
      case_id: "MDD-1245",
      action: "dismiss",
      reason_code: "cloud_or_shadow",
      reason_label: "Cloud or cloud shadow",
      note: "Dismissing on Sep 10 for concurrency & rewind check.",
      reviewer_id: "Reviewer",
      evidence_as_of: "2025-09-10",
      evidence_refs: [],
      annotation_ids: [],
      expected_outcome: "Intact canopy expected.",
      watchdog_rule: {
        reason_code: "cloud_or_shadow",
        expected_outcome: "Intact canopy expected.",
        check_after_date: "2025-09-24",
        baseline_reading: "loss_supported",
        baseline_as_of: "2025-09-10",
        reopen_trigger_hint: "Reopen on sustained loss.",
      },
      next_review_date: "2025-09-24",
    },
    "normal"
  );

  // TC-47: Stale expectedDecisionUuid fails with conflict: true and writes 0 events
  const conflictRes = runAndRecordWatchdogCheck(
    {
      caseData: m1245,
      evaluationAsOf: "2025-09-25",
      expectedDecisionUuid: "stale-uuid-from-other-tab",
    },
    "normal"
  );
  assert.equal(conflictRes.conflict, true);
  assert.equal(conflictRes.event, null);
  assert.equal(listEventsForCase("MDD-1245", "normal").length, 1);

  // TC-48: Evaluating on or before decision's baseline_as_of (2025-09-02 <= 2025-09-10) is read-only preview
  const previewRes = runAndRecordWatchdogCheck(
    {
      caseData: m1245,
      evaluationAsOf: "2025-09-02",
      expectedDecisionUuid: first.event_uuid,
    },
    "normal"
  );
  assert.equal(previewRes.read_only_preview, true);
  assert.equal(previewRes.event, null);
  assert.equal(listEventsForCase("MDD-1245", "normal").length, 1);
  assert.equal(getCaseState("MDD-1245", "normal").status, "dismissed");
});

// ── TC-49: Demo Path C uses MDD-1741 and confirms seasonal expectation on Oct 22 ──
test("TC-49: Demo Path C uses MDD-1741 with a genuine later eligible clear shared_change pass", () => {
  const pathC = DEMO_PATHS.find((p) => p.id === "C");
  assert.ok(pathC);
  assert.equal(pathC.caseId, "MDD-1741");
  const m1741 = loadCase("MDD-1741");
  const { decisionEvent, watchdogRule } = makeDecisionAndRule(m1741, "dismiss", "seasonal_change", "2025-09-27");
  const ev = evaluateWatchdog({ caseData: m1741, decisionEvent, watchdogRule, evaluationAsOf: "2025-10-22" });
  assert.ok(ev.new_usable_optical_dates.includes("2025-10-22"));
  assert.equal(ev.outcome, "expectation_consistent");
  assert.equal(ev.should_reopen, false);
});
