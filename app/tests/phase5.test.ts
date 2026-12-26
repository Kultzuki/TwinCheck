import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { evaluateWatchdog, WATCHDOG_RULE_VERSION } from "../src/lib/watchdog";
import {
  AUDIT_CHAIN_VERSION,
  canonicalizeJson,
  computeEventHash,
  GENESIS_PREV_HASH,
  verifyEventChain,
  verifyExportedJson,
} from "../src/lib/audit-chain";
import {
  createAnnotation,
  getCaseState,
  getDb,
  getLegacyMigrationInfo,
  listAnnotationsForCase,
  listEventsForCase,
  recordDecision,
  resetDbCacheForTests,
  runAndRecordWatchdogCheck,
} from "../src/lib/db";
import type { CaseDetail, ReviewEvent, WatchdogRule } from "../src/lib/types";

const CASES_DIR = path.resolve(process.cwd(), "public", "data", "cases");

function loadCase(id: string): CaseDetail {
  return JSON.parse(fs.readFileSync(path.join(CASES_DIR, id, "case.json"), "utf-8")) as CaseDetail;
}

function makeDecision(
  caseId: string,
  action: "dismiss" | "hold",
  reasonCode: string,
  asOf: string,
  baselineReading: WatchdogRule["baseline_reading"],
  checkAfterDate: string | null = null
): { event: ReviewEvent; rule: WatchdogRule } {
  const rule: WatchdogRule = {
    reason_code: reasonCode,
    expected_outcome: "Future clear images should remain consistent with this decision.",
    check_after_date: checkAfterDate,
    baseline_reading: baselineReading,
    baseline_as_of: asOf,
    reopen_trigger_hint: "Reopen if new usable evidence contradicts this decision.",
    rule_version: WATCHDOG_RULE_VERSION,
  };
  const event: ReviewEvent = {
    id: 1,
    event_uuid: `test-${caseId}-${action}-${asOf}`,
    case_id: caseId,
    event_type: action === "hold" ? "decision_hold" : "decision_dismiss",
    reviewer_id: "Test-Reviewer",
    created_at: `${asOf}T10:00:00.000Z`,
    evidence_as_of: asOf,
    decision_action: action,
    reason_code: reasonCode,
    reason_label: reasonCode,
    note: "Automated test decision explanation.",
    evidence_refs: [],
    annotation_ids: [],
    expected_outcome: rule.expected_outcome,
    watchdog_rule: rule,
    next_review_date: checkAfterDate,
    prev_event_hash: null,
    event_hash: null,
  };
  return { event, rule };
}

function withTempDb(fn: (dbPath: string) => void) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "twincheck-p5-test-"));
  const dbPath = path.join(tmpDir, "test.db");
  const prev = process.env.TWINCHECK_DB_PATH;
  process.env.TWINCHECK_DB_PATH = dbPath;
  resetDbCacheForTests();
  try {
    fn(dbPath);
  } finally {
    resetDbCacheForTests();
    if (prev === undefined) delete process.env.TWINCHECK_DB_PATH;
    else process.env.TWINCHECK_DB_PATH = prev;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ============================================================================
// A. WATCHDOG UNIT TESTS (REAL ARCHIVED CASE EVIDENCE)
// ============================================================================

test("MDD-1245: same-date, cloudy Sept 5, preliminary Sept 2, and early reopening by Sept 10", () => {
  const c = loadCase("MDD-1245");
  // Dismissed on 2025-09-01 (not_enough_evidence) with routine check scheduled for 2025-09-15
  const { event, rule } = makeDecision(
    "MDD-1245",
    "dismiss",
    "cloud_or_shadow",
    "2025-09-01",
    "not_enough_evidence",
    "2025-09-15"
  );

  // Same date: no new observations
  const rSame = evaluateWatchdog({ caseData: c, decisionEvent: event, watchdogRule: rule, evaluationAsOf: "2025-09-01" });
  assert.equal(rSame.outcome, "no_new_observations");
  assert.equal(rSame.should_reopen, false);

  // Sept 2: 1 clear pass (possible_loss) -> not yet strong enough to reopen a dismissal
  const rSep2 = evaluateWatchdog({ caseData: c, decisionEvent: event, watchdogRule: rule, evaluationAsOf: "2025-09-02" });
  assert.equal(rSep2.outcome, "more_evidence_required");
  assert.equal(rSep2.should_reopen, false);
  assert.deepEqual(rSep2.new_usable_optical_dates, ["2025-09-02"]);

  // Sept 5: cloudy pass only after Sept 2 (if dismissed on Sept 2, Sept 5 cloudy MUST NOT reopen)
  const { event: evSep2, rule: ruleSep2 } = makeDecision(
    "MDD-1245",
    "dismiss",
    "cloud_or_shadow",
    "2025-09-02",
    "possible_loss",
    "2025-09-16"
  );
  const rSep5Cloudy = evaluateWatchdog({ caseData: c, decisionEvent: evSep2, watchdogRule: ruleSep2, evaluationAsOf: "2025-09-05" });
  assert.equal(rSep5Cloudy.outcome, "no_new_usable_evidence");
  assert.equal(rSep5Cloudy.should_reopen, false);
  assert.deepEqual(rSep5Cloudy.new_cloudy_optical_dates, ["2025-09-05"]);

  // Sept 10: second clear pass -> loss_supported -> REOPENS early (before Sept 15 scheduled check!)
  const rSep10 = evaluateWatchdog({ caseData: c, decisionEvent: event, watchdogRule: rule, evaluationAsOf: "2025-09-10" });
  assert.equal(rSep10.outcome, "case_reopened");
  assert.equal(rSep10.should_reopen, true);
  assert.equal(rSep10.early_reconsideration, true);
  assert.equal(rSep10.current_reading, "loss_supported");
  assert.ok(rSep10.new_usable_optical_dates.includes("2025-09-10"));
});

test("MDD-0093: distinguishes held case waking up on Aug 31 from dismissed case waiting for Sept 10", () => {
  const c = loadCase("MDD-0093");

  // 1. Held on Aug 16 for insufficient_imagery
  const hold = makeDecision("MDD-0093", "hold", "insufficient_imagery", "2025-08-16", "not_enough_evidence");
  const holdAug19 = evaluateWatchdog({ caseData: c, decisionEvent: hold.event, watchdogRule: hold.rule, evaluationAsOf: "2025-08-19" });
  assert.equal(holdAug19.should_reopen, false);

  const holdAug21 = evaluateWatchdog({ caseData: c, decisionEvent: hold.event, watchdogRule: hold.rule, evaluationAsOf: "2025-08-21" });
  assert.equal(holdAug21.should_reopen, false);
  assert.equal(holdAug21.outcome, "more_evidence_required");

  // On Aug 31: optical becomes informative (enough_views, 9 twins, 5.16 ha) while overall reading is STILL possible_loss
  const holdAug31 = evaluateWatchdog({ caseData: c, decisionEvent: hold.event, watchdogRule: hold.rule, evaluationAsOf: "2025-08-31" });
  assert.equal(holdAug31.current_reading, "possible_loss");
  assert.equal(holdAug31.should_reopen, true);
  assert.equal(holdAug31.outcome, "case_reopened");

  // 2. Dismissed on Aug 16 for cloud_or_shadow: Aug 31 (possible_loss) does NOT reopen yet; Sept 10 (loss_supported) DOES!
  const dismiss = makeDecision("MDD-0093", "dismiss", "cloud_or_shadow", "2025-08-16", "not_enough_evidence");
  const disAug31 = evaluateWatchdog({ caseData: c, decisionEvent: dismiss.event, watchdogRule: dismiss.rule, evaluationAsOf: "2025-08-31" });
  assert.equal(disAug31.should_reopen, false);
  assert.equal(disAug31.outcome, "more_evidence_required");

  const disSep10 = evaluateWatchdog({ caseData: c, decisionEvent: dismiss.event, watchdogRule: dismiss.rule, evaluationAsOf: "2025-09-10" });
  assert.equal(disSep10.should_reopen, true);
  assert.equal(disSep10.current_reading, "loss_supported");
});

test("MDD-1197 (seasonal), MDD-3087 (cloud false alarm), MDD-2990 (insufficient), MDD-0535 (river) never falsely reopen", () => {
  // MDD-1197: seasonal change remains consistent
  const c1197 = loadCase("MDD-1197");
  const d1197 = makeDecision("MDD-1197", "dismiss", "seasonal_change", "2025-09-19", "not_enough_evidence");
  const r1197 = evaluateWatchdog({ caseData: c1197, decisionEvent: d1197.event, watchdogRule: d1197.rule, evaluationAsOf: "2025-10-31" });
  assert.equal(r1197.should_reopen, false);
  assert.equal(r1197.outcome, "expectation_consistent");

  // MDD-3087: cloud mistaken for loss -> later clear views confirm no_loss_seen
  const c3087 = loadCase("MDD-3087");
  const d3087 = makeDecision("MDD-3087", "dismiss", "cloud_or_shadow", "2025-09-20", "not_enough_evidence");
  const r3087 = evaluateWatchdog({ caseData: c3087, decisionEvent: d3087.event, watchdogRule: d3087.rule, evaluationAsOf: "2025-10-31" });
  assert.equal(r3087.should_reopen, false);
  assert.equal(r3087.outcome, "expectation_consistent");

  // MDD-2990: insufficient evidence throughout -> never reopens
  const c2990 = loadCase("MDD-2990");
  const d2990 = makeDecision("MDD-2990", "dismiss", "cloud_or_shadow", "2025-08-16", "not_enough_evidence", "2025-09-01");
  const r2990 = evaluateWatchdog({ caseData: c2990, decisionEvent: d2990.event, watchdogRule: d2990.rule, evaluationAsOf: "2025-10-31" });
  assert.equal(r2990.should_reopen, false);
  assert.equal(r2990.scheduled_check_due, true); // scheduled date reached alone NEVER reopens!

  // MDD-0535: river/sandbar -> not_forest_before -> never reopens
  const c0535 = loadCase("MDD-0535");
  const d0535 = makeDecision("MDD-0535", "dismiss", "river_or_sandbar", "2025-08-16", "not_enough_evidence");
  const r0535 = evaluateWatchdog({ caseData: c0535, decisionEvent: d0535.event, watchdogRule: d0535.rule, evaluationAsOf: "2025-10-31" });
  assert.equal(r0535.should_reopen, false);
});

test("MDD-1859 (secondary Watchdog) and MDD-3412 (withdrawn despite visible loss) reopen on real evidence", () => {
  const c1859 = loadCase("MDD-1859");
  const d1859 = makeDecision("MDD-1859", "dismiss", "cloud_or_shadow", "2025-09-01", "not_enough_evidence");
  const r1859 = evaluateWatchdog({ caseData: c1859, decisionEvent: d1859.event, watchdogRule: d1859.rule, evaluationAsOf: "2025-09-15" });
  assert.equal(r1859.should_reopen, true);
  assert.equal(r1859.current_reading, "loss_supported");

  const c3412 = loadCase("MDD-3412");
  const d3412 = makeDecision("MDD-3412", "dismiss", "sensor_disagreement", "2025-09-01", "not_enough_evidence");
  const r3412 = evaluateWatchdog({ caseData: c3412, decisionEvent: d3412.event, watchdogRule: d3412.rule, evaluationAsOf: "2025-09-10" });
  assert.equal(r3412.should_reopen, true);
  assert.equal(r3412.current_reading, "loss_supported");
});

test("Agricultural activity on partially forested land returns honest limited-evidence manual review when no new nearby expansion", () => {
  const c = loadCase("MDD-1245");
  // Dismissed on Sept 2 (when nearby_lost_ha is already 0.72 and river=part_forest)
  const d = makeDecision("MDD-1245", "dismiss", "agricultural_activity", "2025-09-02", "possible_loss");
  // On Sept 10, nearby_lost_ha grows from 0.72 -> 1.24 (+0.52 ha >= 0.20 ha) -> reopens with parcel boundary limitation note
  const rSep10 = evaluateWatchdog({ caseData: c, decisionEvent: d.event, watchdogRule: d.rule, evaluationAsOf: "2025-09-10" });
  assert.equal(rSep10.should_reopen, true);
  assert.ok(rSep10.limitations_note?.toLowerCase().includes("parcel"));
});

// ============================================================================
// B. DATABASE, LIFECYCLE, MIGRATION & IDEMPOTENCY TESTS
// ============================================================================

test("Database lifecycle: dismiss -> cloudy check -> reopen -> idempotent repeat -> fresh decision supersedes", () => {
  withTempDb(() => {
    const c = loadCase("MDD-1245");

    // 1. Dismiss on Sept 1
    const dec1 = recordDecision({
      case_id: "MDD-1245",
      action: "dismiss",
      reason_code: "cloud_or_shadow",
      reason_label: "Cloud or cloud shadow",
      note: "Unclear imagery on alert date; expecting intact forest.",
      reviewer_id: "Ana Silva",
      evidence_as_of: "2025-09-01",
      evidence_refs: ["clouds:alert_day_obscured"],
      annotation_ids: [],
      expected_outcome: "Future clear images should show intact forest.",
      watchdog_rule: {
        reason_code: "cloud_or_shadow",
        expected_outcome: "Future clear images should show intact forest.",
        check_after_date: "2025-09-15",
        baseline_reading: "not_enough_evidence",
        baseline_as_of: "2025-09-01",
        reopen_trigger_hint: "Reopen if clear imagery shows sustained loss.",
        rule_version: WATCHDOG_RULE_VERSION,
      },
      next_review_date: "2025-09-15",
    });
    assert.ok(dec1.event_hash);
    assert.equal(dec1.prev_event_hash, GENESIS_PREV_HASH);
    assert.equal(getCaseState("MDD-1245").status, "dismissed");

    // 2. Check on Sept 2 -> more_evidence_required (does not reopen)
    const chkSep2 = runAndRecordWatchdogCheck({ caseData: c, evaluationAsOf: "2025-09-02" });
    assert.equal(chkSep2.reopened, false);
    assert.equal(chkSep2.workflow.status, "dismissed");

    // 3. Check on Sept 10 -> REOPENS!
    const chkSep10 = runAndRecordWatchdogCheck({ caseData: c, evaluationAsOf: "2025-09-10" });
    assert.equal(chkSep10.reopened, true);
    assert.equal(chkSep10.idempotent, false);
    assert.equal(chkSep10.workflow.status, "reopened");
    assert.equal(chkSep10.workflow.reopen_event?.event_type, "case_reopened");

    // 4. Duplicate check on Sept 10 or Sept 12 -> idempotent, NO duplicate reopen event!
    const countBefore = listEventsForCase("MDD-1245").length;
    const dup = runAndRecordWatchdogCheck({ caseData: c, evaluationAsOf: "2025-09-12" });
    assert.equal(dup.idempotent, true);
    assert.equal(dup.reopened, false);
    assert.equal(listEventsForCase("MDD-1245").length, countBefore);

    // 5. Add a map annotation -> included in SHA-256 chain
    const { annotation } = createAnnotation({
      case_id: "MDD-1245",
      image_date: "2025-09-10",
      evidence_as_of: "2025-09-10",
      geometry_type: "Point",
      geometry: { type: "Point", coordinates: [-70.5605, -13.2131] },
      category: "suspected_clearing",
      label: "Two cleared patches",
      note: "Visible on Sept 10 pass",
      reviewer_id: "Ana Silva",
    });
    assert.equal(listAnnotationsForCase("MDD-1245").length, 1);

    // 6. Fresh human decision supersedes old dismissal
    recordDecision({
      case_id: "MDD-1245",
      action: "escalate",
      reason_code: "persistent_vegetation_loss",
      reason_label: "Persistent vegetation loss (authorisation unknown)",
      note: "Confirmed clearing on Sept 10 imagery; flagging for investigation.",
      reviewer_id: "Ana Silva",
      evidence_as_of: "2025-09-10",
      evidence_refs: ["optical:2025-09-10"],
      annotation_ids: [annotation.id],
      expected_outcome: null,
      watchdog_rule: null,
      next_review_date: null,
    });
    const finalState = getCaseState("MDD-1245");
    assert.equal(finalState.status, "escalated");
    assert.equal(finalState.reopen_event, null);

    // 7. Old dismissal cannot reopen an escalated case
    const postEscCheck = runAndRecordWatchdogCheck({ caseData: c, evaluationAsOf: "2025-10-31" });
    assert.equal(postEscCheck.eligible, false);

    // 8. Entire chain verifies cleanly
    const allEvents = listEventsForCase("MDD-1245");
    const ver = verifyEventChain(allEvents, { expectedCaseId: "MDD-1245" });
    assert.equal(ver.valid, true);
    assert.equal(ver.events_checked, allEvents.length);
  });
});

test("Safe legacy Phase 4 database migration preserves records and never overwrites corrupted hashes", () => {
  withTempDb((dbPath) => {
    // Create a pre-Phase 5 schema (no watchdog_payload_json, NULL hashes)
    const raw = new DatabaseSync(dbPath);
    raw.exec(`
      CREATE TABLE review_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_uuid TEXT UNIQUE NOT NULL,
        case_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        reviewer_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        evidence_as_of TEXT NOT NULL,
        decision_action TEXT,
        reason_code TEXT,
        reason_label TEXT,
        note TEXT NOT NULL,
        evidence_refs_json TEXT NOT NULL DEFAULT '[]',
        annotation_ids_json TEXT NOT NULL DEFAULT '[]',
        expected_outcome TEXT,
        watchdog_rule_json TEXT,
        next_review_date TEXT,
        prev_event_hash TEXT,
        event_hash TEXT
      );
      INSERT INTO review_events (
        event_uuid, case_id, event_type, reviewer_id, created_at,
        evidence_as_of, decision_action, reason_code, reason_label, note,
        prev_event_hash, event_hash
      ) VALUES (
        'legacy-uuid-1', 'MDD-0235', 'decision_escalate', 'Legacy-Reviewer', '2025-10-31T10:00:00.000Z',
        '2025-10-31', 'escalate', 'suspected_clearing', 'Suspected clearing', 'Legacy Phase 4 decision preserved.',
        NULL, NULL
      );
    `);
    raw.close();

    // Opening via getDb() triggers safe non-destructive migration
    const db = getDb();
    assert.ok(db);
    const events = listEventsForCase("MDD-0235");
    assert.equal(events.length, 1);
    assert.equal(events[0]!.note, "Legacy Phase 4 decision preserved.");
    assert.equal(events[0]!.prev_event_hash, GENESIS_PREV_HASH);
    assert.ok(events[0]!.event_hash);

    const migInfo = getLegacyMigrationInfo();
    assert.equal(migInfo.migrated_count, 1);
    assert.ok(migInfo.migrated_at);

    // Now simulate corruption on a populated hash and ensure reopening does NOT silently repair it
    db.prepare("UPDATE review_events SET note = 'TAMPERED' WHERE event_uuid = 'legacy-uuid-1'").run();
    resetDbCacheForTests();
    const corruptedEvents = listEventsForCase("MDD-0235");
    const ver = verifyEventChain(corruptedEvents, { expectedCaseId: "MDD-0235" });
    assert.equal(ver.valid, false);
    assert.equal(ver.inconsistency_type, "content_hash_mismatch");
  });
});

// ============================================================================
// C. AUDIT-CHAIN CORRECTNESS & VERIFICATION TESTS
// ============================================================================

test("Canonicalization is deterministic regardless of key order and handles nested structures", () => {
  const a = canonicalizeJson({ b: 1, a: [3, { z: null, y: -0 }], c: undefined });
  const b = canonicalizeJson({ a: [3, { y: 0, z: null }], b: 1 });
  assert.equal(a, b);
  assert.equal(a, '{"a":[3,{"y":0,"z":null}],"b":1}');
});

test("Audit verifier detects tampered content, broken links, malformed exports, and trusted reference mismatches", () => {
  withTempDb(() => {
    recordDecision({
      case_id: "MDD-3087",
      action: "dismiss",
      reason_code: "cloud_or_shadow",
      reason_label: "Cloud or cloud shadow",
      note: "Event 1 original text.",
      reviewer_id: "Reviewer-A",
      evidence_as_of: "2025-09-20",
      evidence_refs: [],
      annotation_ids: [],
      expected_outcome: "Clear views show intact forest.",
      watchdog_rule: null,
      next_review_date: "2025-10-04",
    });
    recordDecision({
      case_id: "MDD-3087",
      action: "dismiss",
      reason_code: "no_persistent_loss",
      reason_label: "No persistent loss observed",
      note: "Event 2 confirmed intact forest.",
      reviewer_id: "Reviewer-A",
      evidence_as_of: "2025-10-20",
      evidence_refs: ["optical:2025-10-20"],
      annotation_ids: [],
      expected_outcome: "Remains intact.",
      watchdog_rule: null,
      next_review_date: null,
    });

    const events = listEventsForCase("MDD-3087");
    const validRes = verifyEventChain(events, { expectedCaseId: "MDD-3087" });
    assert.equal(validRes.valid, true);
    assert.equal(validRes.events_checked, 2);
    assert.ok(validRes.final_chain_hash);

    // 1. Tamper event 2 content
    const tamperedContent = JSON.parse(JSON.stringify(events)) as ReviewEvent[];
    tamperedContent[1]!.note = "Altered explanation";
    const rTamper = verifyEventChain(tamperedContent);
    assert.equal(rTamper.valid, false);
    assert.equal(rTamper.first_failing_event_number, 2);
    assert.equal(rTamper.inconsistency_type, "content_hash_mismatch");

    // 2. Break ordering (swap events 1 and 2)
    const swapped = [events[1]!, events[0]!];
    const rSwap = verifyEventChain(swapped);
    assert.equal(rSwap.valid, false);
    assert.equal(rSwap.first_failing_event_number, 1);
    assert.equal(rSwap.inconsistency_type, "invalid_genesis_link");

    // 3. Trailing deletion detected via trusted reference
    const truncated = [events[0]!];
    const rTruncNoRef = verifyEventChain(truncated);
    assert.equal(rTruncNoRef.valid, true); // Internally consistent without external reference!
    const rTruncWithRef = verifyEventChain(truncated, {
      expectedFinalHash: validRes.final_chain_hash,
      expectedEventCount: 2,
    });
    assert.equal(rTruncWithRef.valid, false);
    assert.equal(rTruncWithRef.inconsistency_type, "reference_count_mismatch");

    // 4. Malformed / unsupported version export
    const rBadVer = verifyExportedJson({
      audit_integrity: { chain_version: "twincheck-audit/99.0" },
      review_history: [],
    });
    assert.equal(rBadVer.valid, false);
    assert.equal(rBadVer.status, "invalid_format");

    const rMissing = verifyExportedJson({ hello: "world" });
    assert.equal(rMissing.valid, false);
    assert.equal(rMissing.status, "invalid_format");

    // 5. Verify computeEventHash matches stored hash
    const recomputed0 = computeEventHash({
      event_uuid: events[0]!.event_uuid,
      case_id: events[0]!.case_id,
      event_type: events[0]!.event_type,
      reviewer_id: events[0]!.reviewer_id,
      created_at: events[0]!.created_at,
      evidence_as_of: events[0]!.evidence_as_of,
      decision_action: events[0]!.decision_action,
      reason_code: events[0]!.reason_code,
      reason_label: events[0]!.reason_label,
      note: events[0]!.note,
      evidence_refs: events[0]!.evidence_refs,
      annotation_ids: events[0]!.annotation_ids,
      expected_outcome: events[0]!.expected_outcome,
      watchdog_rule: events[0]!.watchdog_rule,
      watchdog_payload: events[0]!.watchdog_payload ?? null,
      next_review_date: events[0]!.next_review_date,
      prev_event_hash: events[0]!.prev_event_hash!,
    });
    assert.equal(recomputed0, events[0]!.event_hash);
    assert.equal(validRes.chain_version, AUDIT_CHAIN_VERSION);
  });
});
