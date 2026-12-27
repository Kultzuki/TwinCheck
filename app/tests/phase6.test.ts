import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  createAnnotation,
  getCaseState,
  getDemoWorkspaceStats,
  listAnnotationsForCase,
  listEventsForCase,
  recordDecision,
  resetDbCacheForTests,
  resetDemoWorkspace,
  resolveDbPath,
} from "../src/lib/db";
import { verifyEventChain } from "../src/lib/audit-chain";
import { resolveWorkspaceFromRequest } from "../src/lib/workspace";

function makeTempDbPair() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "twincheck-p6-"));
  const normalPath = path.join(dir, "normal.db");
  const demoPath = path.join(dir, "demo.db");
  process.env.TWINCHECK_DB_PATH = normalPath;
  process.env.TWINCHECK_DEMO_DB_PATH = demoPath;
  resetDbCacheForTests();
  return { dir, normalPath, demoPath };
}

test("Workspace request validation accepts normal/demo and rejects invalid or conflicting values", () => {
  const rDefault = resolveWorkspaceFromRequest(new Request("http://localhost:3000/api/cases"));
  assert.equal(rDefault.workspace, "normal");
  assert.equal(rDefault.error, undefined);

  const rDemoHeader = resolveWorkspaceFromRequest(
    new Request("http://localhost:3000/api/cases", {
      headers: { "x-twincheck-workspace": "demo" },
    })
  );
  assert.equal(rDemoHeader.workspace, "demo");
  assert.equal(rDemoHeader.error, undefined);

  const rDemoQuery = resolveWorkspaceFromRequest(
    new Request("http://localhost:3000/api/cases?workspace=demo")
  );
  assert.equal(rDemoQuery.workspace, "demo");

  const rInvalid = resolveWorkspaceFromRequest(
    new Request("http://localhost:3000/api/cases?workspace=prod_wipe")
  );
  assert.ok(rInvalid.error);

  const rConflict = resolveWorkspaceFromRequest(
    new Request("http://localhost:3000/api/cases?workspace=demo", {
      headers: { "x-twincheck-workspace": "normal" },
    })
  );
  assert.ok(rConflict.error);
});

test("Hard DB isolation fails closed when demo path aliases normal DB path", () => {
  const { normalPath } = makeTempDbPair();
  process.env.TWINCHECK_DEMO_DB_PATH = normalPath;
  resetDbCacheForTests();
  assert.throws(() => resolveDbPath("demo"), /database isolation error/i);
  assert.throws(() => resolveDbPath("normal"), /database isolation error/i);
});

test("Demo writes never enter normal DB, and repeated demo resets preserve normal records & valid audit chains", () => {
  makeTempDbPair();

  // 1. Write genuine record into normal workspace
  recordDecision(
    {
      case_id: "MDD-0235",
      action: "escalate",
      reason_code: "suspected_mining",
      reason_label: "Suspected mining disturbance (authorisation unknown)",
      note: "Genuine reviewer escalation in normal workspace.",
      reviewer_id: "RealReviewer",
      evidence_as_of: "2025-10-31",
      evidence_refs: ["optical:2025-10-10"],
      annotation_ids: [],
      expected_outcome: null,
      watchdog_rule: null,
      next_review_date: null,
    },
    "normal"
  );

  // 2. Write simulated records into demo workspace
  recordDecision(
    {
      case_id: "MDD-1245",
      action: "dismiss",
      reason_code: "cloud_or_shadow",
      reason_label: "Cloud or cloud shadow",
      note: "Simulated demo dismissal on September 1.",
      reviewer_id: "Demo Reviewer (Simulated)",
      evidence_as_of: "2025-09-01",
      evidence_refs: [],
      annotation_ids: [],
      expected_outcome: "Future clear imagery should show intact canopy.",
      watchdog_rule: {
        reason_code: "cloud_or_shadow",
        expected_outcome: "Future clear imagery should show intact canopy.",
        check_after_date: "2025-09-15",
        baseline_reading: "not_enough_evidence",
        baseline_as_of: "2025-09-01",
        reopen_trigger_hint: "Reopen on sustained loss.",
      },
      next_review_date: "2025-09-15",
    },
    "demo"
  );
  createAnnotation(
    {
      case_id: "MDD-1245",
      image_date: "2025-09-01",
      evidence_as_of: "2025-09-01",
      geometry_type: "Point",
      geometry: { type: "Point", coordinates: [-70.5605, -13.2131] },
      category: "cloud_obstruction",
      label: "Demo cloud note",
      note: "Isolated demo map note",
      reviewer_id: "Demo Reviewer (Simulated)",
    },
    "demo"
  );

  // Confirm strict isolation before reset
  assert.equal(listEventsForCase("MDD-1245", "normal").length, 0);
  assert.equal(listEventsForCase("MDD-0235", "demo").length, 0);
  assert.equal(listEventsForCase("MDD-0235", "normal").length, 1);
  assert.equal(getDemoWorkspaceStats().event_count, 2);
  assert.equal(getDemoWorkspaceStats().annotation_count, 1);

  // 3. Reset demo workspace twice and verify normal DB is untouched
  const firstReset = resetDemoWorkspace();
  assert.equal(firstReset.cleared_events, 2);
  assert.equal(firstReset.cleared_annotations, 1);
  assert.equal(getDemoWorkspaceStats().event_count, 0);
  assert.equal(listAnnotationsForCase("MDD-1245", "demo").length, 0);

  // Normal DB still intact and passes SHA-256 chain verification!
  const normalEvents = listEventsForCase("MDD-0235", "normal");
  assert.equal(normalEvents.length, 1);
  assert.equal(getCaseState("MDD-0235", "normal").status, "escalated");
  assert.equal(verifyEventChain(normalEvents, { expectedCaseId: "MDD-0235" }).valid, true);

  // 4. Write again to demo after reset -> fresh valid GENESIS audit chain
  const postResetEv = recordDecision(
    {
      case_id: "MDD-3087",
      action: "dismiss",
      reason_code: "cloud_or_shadow",
      reason_label: "Cloud or cloud shadow",
      note: "Post-reset demo dismissal on cloud false positive.",
      reviewer_id: "Demo Reviewer (Simulated)",
      evidence_as_of: "2025-09-20",
      evidence_refs: [],
      annotation_ids: [],
      expected_outcome: "Clear follow-up views should show intact forest.",
      watchdog_rule: {
        reason_code: "cloud_or_shadow",
        expected_outcome: "Clear follow-up views should show intact forest.",
        check_after_date: "2025-10-04",
        baseline_reading: "not_enough_evidence",
        baseline_as_of: "2025-09-20",
        reopen_trigger_hint: "Reopen on sustained loss.",
      },
      next_review_date: "2025-10-04",
    },
    "demo"
  );
  assert.equal(postResetEv.prev_event_hash, "GENESIS");
  const demoAfter = listEventsForCase("MDD-3087", "demo");
  assert.equal(verifyEventChain(demoAfter, { expectedCaseId: "MDD-3087" }).valid, true);

  // Second reset succeeds cleanly
  const secondReset = resetDemoWorkspace();
  assert.equal(secondReset.cleared_events, 1);
  assert.equal(listEventsForCase("MDD-0235", "normal").length, 1);
});
