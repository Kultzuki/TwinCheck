import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  AnnotationCategory,
  CaseDetail,
  CaseWorkflowState,
  DecisionAction,
  GeoJSONGeometry,
  ReviewAnnotation,
  ReviewEvent,
  WatchdogEvaluationPayload,
  WatchdogRule,
} from "./types";
import {
  AUDIT_CHAIN_VERSION,
  computeContentDigest,
  computeEventHash,
  GENESIS_PREV_HASH,
} from "./audit-chain";
import { evaluateWatchdog } from "./watchdog";
import type { WorkspaceMode } from "./workspace";

const DB_DIR = path.join(process.cwd(), "data");

const cachedDbs = new Map<WorkspaceMode, { db: DatabaseSync; dbPath: string }>();

function resolveCanonicalPath(targetPath: string): string {
  const abs = path.resolve(targetPath);
  try {
    return fs.realpathSync.native(abs);
  } catch {
    // Target does not exist yet: resolve the deepest existing ancestor directory
    const tail: string[] = [];
    let cur = abs;
    while (true) {
      const parent = path.dirname(cur);
      if (parent === cur) break;
      tail.unshift(path.basename(cur));
      cur = parent;
      try {
        const realAncestor = fs.realpathSync.native(cur);
        return path.join(realAncestor, ...tail);
      } catch {
        // continue walking up
      }
    }
    return abs;
  }
}

function getFileIdentity(targetPath: string): { canonical: string; dev: number | null; ino: number | null } {
  const canonical = resolveCanonicalPath(targetPath);
  try {
    const st = fs.statSync(canonical);
    return { canonical, dev: Number(st.dev), ino: Number(st.ino) };
  } catch {
    return { canonical, dev: null, ino: null };
  }
}

/**
 * Fail-closed identity guard verifying that the normal and demonstration SQLite
 * database paths never refer to the same physical file (including via symlinks,
 * hardlinks, or case-insensitive filesystem aliases).
 */
export function assertDistinctDbFiles(normalPath: string, demoPath: string): void {
  const normId = getFileIdentity(normalPath);
  const demoId = getFileIdentity(demoPath);

  const sameCanonical =
    process.platform === "darwin" || process.platform === "win32"
      ? normId.canonical.toLowerCase() === demoId.canonical.toLowerCase()
      : normId.canonical === demoId.canonical;

  if (sameCanonical) {
    throw new Error(
      `Database isolation error: demonstration database (${demoPath}) resolves to the same canonical file as normal database (${normalPath}).`
    );
  }

  if (
    normId.dev !== null &&
    normId.ino !== null &&
    demoId.dev !== null &&
    demoId.ino !== null &&
    normId.dev === demoId.dev &&
    normId.ino === demoId.ino
  ) {
    throw new Error(
      `Database isolation error: demonstration database (${demoPath}) shares the same physical device/inode as normal database (${normalPath}).`
    );
  }
}

export function resolveDbPath(workspace: WorkspaceMode = "normal"): string {
  const normalPath = path.resolve(
    process.env.TWINCHECK_DB_PATH || path.join(DB_DIR, "twincheck.db")
  );
  const demoPath = path.resolve(
    process.env.TWINCHECK_DEMO_DB_PATH || path.join(DB_DIR, "twincheck.demo.db")
  );
  // Fail closed whenever normal and demo paths resolve to the same physical file
  assertDistinctDbFiles(normalPath, demoPath);
  return workspace === "normal" ? normalPath : demoPath;
}

/** Allows isolated automated tests to close and swap the SQLite databases safely. */
export function resetDbCacheForTests(): void {
  for (const entry of cachedDbs.values()) {
    try {
      entry.db.close();
    } catch {
      // ignore close errors
    }
  }
  cachedDbs.clear();
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS review_events (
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
      watchdog_payload_json TEXT,
      next_review_date TEXT,
      prev_event_hash TEXT,
      event_hash TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_review_events_case_id
      ON review_events(case_id, id);

    CREATE TABLE IF NOT EXISTS annotations (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      image_date TEXT NOT NULL,
      evidence_as_of TEXT NOT NULL,
      geometry_type TEXT NOT NULL,
      geometry_json TEXT NOT NULL,
      category TEXT NOT NULL,
      label TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      reviewer_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_annotations_case_id
      ON annotations(case_id, created_at);
  `);

  // Safe, non-destructive column migration for pre-Phase 5 databases
  const cols = db.prepare("PRAGMA table_info(review_events)").all() as Array<{ name: string }>;
  const hasWatchdogPayload = cols.some((c) => c.name === "watchdog_payload_json");
  if (!hasWatchdogPayload) {
    db.exec("ALTER TABLE review_events ADD COLUMN watchdog_payload_json TEXT;");
  }

  // Safely enroll any pre-Phase 5 unhashed legacy records (never overwrites existing hashes)
  migrateLegacyUnhashedEvents(db);
}

/**
 * Repeatable, non-destructive migration for Phase 4 databases that contain
 * review_events rows with NULL prev_event_hash / event_hash.
 *
 * Safety guarantees:
 * - Preserves every existing record, content, timestamp, and ordering.
 * - NEVER recomputes or overwrites any row that already has a non-null event_hash
 *   (so corruption in a populated chain is never silently repaired).
 * - Records legacy migration metadata in schema_meta so exports honestly disclose
 *   that cryptographic protection began at migration time.
 */
export function migrateLegacyUnhashedEvents(db: DatabaseSync): { migratedCount: number } {
  const nullCases = db
    .prepare("SELECT DISTINCT case_id FROM review_events WHERE event_hash IS NULL OR prev_event_hash IS NULL")
    .all() as Array<{ case_id: string }>;

  if (nullCases.length === 0) {
    return { migratedCount: 0 };
  }

  let migratedCount = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    const updateStmt = db.prepare(
      "UPDATE review_events SET prev_event_hash = ?, event_hash = ? WHERE id = ? AND event_hash IS NULL"
    );

    for (const { case_id } of nullCases) {
      const rows = db
        .prepare("SELECT * FROM review_events WHERE case_id = ? ORDER BY id ASC")
        .all(case_id) as Record<string, unknown>[];

      let prevHash = GENESIS_PREV_HASH;
      for (const raw of rows) {
        const ev = rowToEvent(raw);
        if (ev.event_hash && ev.prev_event_hash) {
          // Existing populated hash: preserve untouched
          prevHash = ev.event_hash;
          continue;
        }
        const computed = computeEventHash({
          event_uuid: ev.event_uuid,
          case_id: ev.case_id,
          event_type: ev.event_type,
          reviewer_id: ev.reviewer_id,
          created_at: ev.created_at,
          evidence_as_of: ev.evidence_as_of,
          decision_action: ev.decision_action,
          reason_code: ev.reason_code,
          reason_label: ev.reason_label,
          note: ev.note,
          evidence_refs: ev.evidence_refs,
          annotation_ids: ev.annotation_ids,
          expected_outcome: ev.expected_outcome,
          watchdog_rule: ev.watchdog_rule,
          watchdog_payload: ev.watchdog_payload ?? null,
          next_review_date: ev.next_review_date,
          prev_event_hash: prevHash,
        });
        updateStmt.run(prevHash, computed, ev.id);
        prevHash = computed;
        migratedCount += 1;
      }
    }

    if (migratedCount > 0) {
      const now = new Date().toISOString();
      db.prepare(
        "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('legacy_chain_migrated_at', ?)"
      ).run(now);
      const existingTotal = db
        .prepare("SELECT value FROM schema_meta WHERE key = 'legacy_chain_migrated_count'")
        .get() as { value: string } | undefined;
      const total = Number(existingTotal?.value ?? 0) + migratedCount;
      db.prepare(
        "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('legacy_chain_migrated_count', ?)"
      ).run(String(total));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { migratedCount };
}

export function getLegacyMigrationInfo(workspace: WorkspaceMode = "normal"): {
  migrated_at: string | null;
  migrated_count: number;
} {
  const db = getDb(workspace);
  const atRow = db
    .prepare("SELECT value FROM schema_meta WHERE key = 'legacy_chain_migrated_at'")
    .get() as { value: string } | undefined;
  const countRow = db
    .prepare("SELECT value FROM schema_meta WHERE key = 'legacy_chain_migrated_count'")
    .get() as { value: string } | undefined;
  return {
    migrated_at: atRow?.value ?? null,
    migrated_count: Number(countRow?.value ?? 0),
  };
}

export function getDb(workspace: WorkspaceMode = "normal"): DatabaseSync {
  const dbPath = resolveDbPath(workspace);
  const existing = cachedDbs.get(workspace);
  if (existing && existing.dbPath === dbPath) return existing.db;
  if (existing) {
    try {
      existing.db.close();
    } catch {
      // ignore
    }
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  cachedDbs.set(workspace, { db, dbPath });
  return db;
}

function rowToEvent(row: Record<string, unknown>): ReviewEvent {
  return {
    id: Number(row.id),
    event_uuid: String(row.event_uuid),
    case_id: String(row.case_id),
    event_type: row.event_type as ReviewEvent["event_type"],
    reviewer_id: String(row.reviewer_id),
    created_at: String(row.created_at),
    evidence_as_of: String(row.evidence_as_of),
    decision_action: (row.decision_action as DecisionAction | null) ?? null,
    reason_code: (row.reason_code as string | null) ?? null,
    reason_label: (row.reason_label as string | null) ?? null,
    note: String(row.note),
    evidence_refs: JSON.parse(String(row.evidence_refs_json || "[]")),
    annotation_ids: JSON.parse(String(row.annotation_ids_json || "[]")),
    expected_outcome: (row.expected_outcome as string | null) ?? null,
    watchdog_rule: row.watchdog_rule_json
      ? (JSON.parse(String(row.watchdog_rule_json)) as WatchdogRule)
      : null,
    watchdog_payload: row.watchdog_payload_json
      ? (JSON.parse(String(row.watchdog_payload_json)) as WatchdogEvaluationPayload)
      : null,
    next_review_date: (row.next_review_date as string | null) ?? null,
    prev_event_hash: (row.prev_event_hash as string | null) ?? null,
    event_hash: (row.event_hash as string | null) ?? null,
  };
}

function rowToAnnotation(row: Record<string, unknown>): ReviewAnnotation {
  return {
    id: String(row.id),
    case_id: String(row.case_id),
    image_date: String(row.image_date),
    evidence_as_of: String(row.evidence_as_of),
    geometry_type: row.geometry_type as "Polygon" | "Point",
    geometry: JSON.parse(String(row.geometry_json)) as GeoJSONGeometry,
    category: row.category as AnnotationCategory,
    label: String(row.label),
    note: String(row.note),
    reviewer_id: String(row.reviewer_id),
    created_at: String(row.created_at),
    archived: Boolean(row.archived),
  };
}

interface AppendEventInput {
  case_id: string;
  event_type: ReviewEvent["event_type"];
  reviewer_id: string;
  created_at?: string;
  evidence_as_of: string;
  decision_action: DecisionAction | null;
  reason_code: string | null;
  reason_label: string | null;
  note: string;
  evidence_refs: string[];
  annotation_ids: string[];
  expected_outcome: string | null;
  watchdog_rule: WatchdogRule | null;
  watchdog_payload: WatchdogEvaluationPayload | null;
  next_review_date: string | null;
}

/**
 * Centralized hash-linked event writer.
 * Must be called inside an active BEGIN IMMEDIATE transaction so concurrent
 * writers cannot fork the per-case SHA-256 chain.
 */
function insertChainedEventInTx(db: DatabaseSync, input: AppendEventInput): ReviewEvent {
  const lastRow = db
    .prepare("SELECT event_hash FROM review_events WHERE case_id = ? ORDER BY id DESC LIMIT 1")
    .get(input.case_id) as { event_hash: string | null } | undefined;

  const prevEventHash = lastRow?.event_hash ?? GENESIS_PREV_HASH;
  const eventUuid = crypto.randomUUID();
  const createdAt = input.created_at ?? new Date().toISOString();

  const eventHash = computeEventHash({
    event_uuid: eventUuid,
    case_id: input.case_id,
    event_type: input.event_type,
    reviewer_id: input.reviewer_id,
    created_at: createdAt,
    evidence_as_of: input.evidence_as_of,
    decision_action: input.decision_action,
    reason_code: input.reason_code,
    reason_label: input.reason_label,
    note: input.note,
    evidence_refs: input.evidence_refs,
    annotation_ids: input.annotation_ids,
    expected_outcome: input.expected_outcome,
    watchdog_rule: input.watchdog_rule,
    watchdog_payload: input.watchdog_payload,
    next_review_date: input.next_review_date,
    prev_event_hash: prevEventHash,
  });

  const res = db
    .prepare(`
      INSERT INTO review_events (
        event_uuid, case_id, event_type, reviewer_id, created_at,
        evidence_as_of, decision_action, reason_code, reason_label, note,
        evidence_refs_json, annotation_ids_json, expected_outcome,
        watchdog_rule_json, watchdog_payload_json, next_review_date,
        prev_event_hash, event_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      eventUuid,
      input.case_id,
      input.event_type,
      input.reviewer_id,
      createdAt,
      input.evidence_as_of,
      input.decision_action,
      input.reason_code,
      input.reason_label,
      input.note,
      JSON.stringify(input.evidence_refs),
      JSON.stringify(input.annotation_ids),
      input.expected_outcome,
      input.watchdog_rule ? JSON.stringify(input.watchdog_rule) : null,
      input.watchdog_payload ? JSON.stringify(input.watchdog_payload) : null,
      input.next_review_date,
      prevEventHash,
      eventHash
    );

  const row = db
    .prepare("SELECT * FROM review_events WHERE id = ?")
    .get(Number(res.lastInsertRowid)) as Record<string, unknown>;
  return rowToEvent(row);
}

export function listEventsForCase(
  caseId: string,
  workspace: WorkspaceMode = "normal"
): ReviewEvent[] {
  const db = getDb(workspace);
  const rows = db
    .prepare("SELECT * FROM review_events WHERE case_id = ? ORDER BY id ASC")
    .all(caseId) as Record<string, unknown>[];
  return rows.map(rowToEvent);
}

export function listAllEvents(workspace: WorkspaceMode = "normal"): ReviewEvent[] {
  const db = getDb(workspace);
  const rows = db
    .prepare("SELECT * FROM review_events ORDER BY id DESC")
    .all() as Record<string, unknown>[];
  return rows.map(rowToEvent);
}

export function listAnnotationsForCase(
  caseId: string,
  workspace: WorkspaceMode = "normal"
): ReviewAnnotation[] {
  const db = getDb(workspace);
  const rows = db
    .prepare("SELECT * FROM annotations WHERE case_id = ? ORDER BY created_at ASC")
    .all(caseId) as Record<string, unknown>[];
  return rows.map(rowToAnnotation);
}

export function listAllAnnotations(workspace: WorkspaceMode = "normal"): ReviewAnnotation[] {
  const db = getDb(workspace);
  const rows = db
    .prepare("SELECT * FROM annotations WHERE archived = 0 ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map(rowToAnnotation);
}

export function defaultCaseWorkflowState(caseId: string, annotationCount = 0): CaseWorkflowState {
  return {
    case_id: caseId,
    status: "pending",
    latest_decision: null,
    latest_watchdog_event: null,
    reopen_event: null,
    monitoring_state: "not_monitored",
    next_review_date: null,
    updated_at: null,
    event_count: 0,
    annotation_count: annotationCount,
  };
}

export function projectCaseState(
  caseId: string,
  events: ReviewEvent[],
  annotationCount = 0
): CaseWorkflowState {
  const state = defaultCaseWorkflowState(caseId, annotationCount);

  for (const ev of events) {
    state.event_count += 1;
    state.updated_at = ev.created_at;

    if (ev.decision_action) {
      state.status =
        ev.decision_action === "escalate"
          ? "escalated"
          : ev.decision_action === "dismiss"
          ? "dismissed"
          : "hold";
      state.latest_decision = ev;
      state.reopen_event = null;
      state.latest_watchdog_event = null;
      state.next_review_date = ev.next_review_date;
      state.monitoring_state =
        ev.decision_action === "escalate"
          ? "not_monitored"
          : ev.decision_action === "hold"
          ? "awaiting_imagery"
          : "monitoring";
    } else if (ev.event_type === "case_reopened") {
      // Only reopen if this event corresponds to the current active decision (not superseded)
      const targetUuid = ev.watchdog_payload?.evaluated_decision_uuid;
      if (!targetUuid || state.latest_decision?.event_uuid === targetUuid) {
        state.status = "reopened";
        state.reopen_event = ev;
        state.latest_watchdog_event = ev;
        state.monitoring_state = "reopened";
      }
    } else if (
      ev.event_type === "watchdog_checked" ||
      ev.event_type === "watchdog_no_usable_evidence" ||
      ev.event_type === "watchdog_evidence_updated"
    ) {
      const targetUuid = ev.watchdog_payload?.evaluated_decision_uuid;
      if (!targetUuid || state.latest_decision?.event_uuid === targetUuid) {
        const baselineAsOf =
          state.latest_decision?.watchdog_rule?.baseline_as_of ??
          state.latest_decision?.evidence_as_of ??
          "";
        const evAsOf = ev.watchdog_payload?.evaluation_as_of ?? ev.evidence_as_of;
        const prevAsOf =
          state.latest_watchdog_event?.watchdog_payload?.evaluation_as_of ??
          state.latest_watchdog_event?.evidence_as_of ??
          "";
        // Ignore pre-decision checks and never let an earlier evaluation overwrite a more advanced one
        if (evAsOf > baselineAsOf && (!prevAsOf || evAsOf >= prevAsOf)) {
          if (state.status !== "reopened") {
            state.latest_watchdog_event = ev;
            if (ev.watchdog_payload?.monitoring_state) {
              state.monitoring_state = ev.watchdog_payload.monitoring_state;
            }
          }
        }
      }
    }
  }

  return state;
}

export function getAllCaseStates(
  workspace: WorkspaceMode = "normal"
): Record<string, CaseWorkflowState> {
  const db = getDb(workspace);
  const rows = db
    .prepare("SELECT * FROM review_events ORDER BY id ASC")
    .all() as Record<string, unknown>[];
  const annCounts = db
    .prepare("SELECT case_id, COUNT(*) as cnt FROM annotations WHERE archived = 0 GROUP BY case_id")
    .all() as Array<{ case_id: string; cnt: number }>;

  const annMap = new Map<string, number>();
  for (const r of annCounts) annMap.set(String(r.case_id), Number(r.cnt));

  const eventsByCase = new Map<string, ReviewEvent[]>();
  for (const raw of rows) {
    const ev = rowToEvent(raw);
    const list = eventsByCase.get(ev.case_id) ?? [];
    list.push(ev);
    eventsByCase.set(ev.case_id, list);
  }

  const states: Record<string, CaseWorkflowState> = {};
  for (const [cid, evs] of eventsByCase.entries()) {
    states[cid] = projectCaseState(cid, evs, annMap.get(cid) ?? 0);
  }
  for (const [cid, cnt] of annMap.entries()) {
    if (!states[cid]) {
      states[cid] = defaultCaseWorkflowState(cid, cnt);
    }
  }
  return states;
}

export function getCaseState(
  caseId: string,
  workspace: WorkspaceMode = "normal"
): CaseWorkflowState {
  const events = listEventsForCase(caseId, workspace);
  const anns = listAnnotationsForCase(caseId, workspace).filter((a) => !a.archived);
  return projectCaseState(caseId, events, anns.length);
}

export function recordDecision(
  input: {
    case_id: string;
    action: DecisionAction;
    reason_code: string;
    reason_label: string;
    note: string;
    reviewer_id: string;
    evidence_as_of: string;
    evidence_refs: string[];
    annotation_ids: string[];
    expected_outcome: string | null;
    watchdog_rule: WatchdogRule | null;
    next_review_date: string | null;
  },
  workspace: WorkspaceMode = "normal"
): ReviewEvent {
  const db = getDb(workspace);
  const eventType =
    input.action === "escalate"
      ? "decision_escalate"
      : input.action === "dismiss"
      ? "decision_dismiss"
      : "decision_hold";

  db.exec("BEGIN IMMEDIATE");
  try {
    const event = insertChainedEventInTx(db, {
      case_id: input.case_id,
      event_type: eventType,
      reviewer_id: input.reviewer_id,
      evidence_as_of: input.evidence_as_of,
      decision_action: input.action,
      reason_code: input.reason_code,
      reason_label: input.reason_label,
      note: input.note,
      evidence_refs: input.evidence_refs,
      annotation_ids: input.annotation_ids,
      expected_outcome: input.expected_outcome,
      watchdog_rule: input.watchdog_rule,
      watchdog_payload: null,
      next_review_date: input.next_review_date,
    });
    db.exec("COMMIT");
    return event;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function createAnnotation(
  input: {
    case_id: string;
    image_date: string;
    evidence_as_of: string;
    geometry_type: "Polygon" | "Point";
    geometry: GeoJSONGeometry;
    category: AnnotationCategory;
    label: string;
    note: string;
    reviewer_id: string;
  },
  workspace: WorkspaceMode = "normal"
): { annotation: ReviewAnnotation; event: ReviewEvent } {
  const db = getDb(workspace);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  // Cryptographically commit annotation geometry and metadata into the chained audit event
  const annotationDigest = computeContentDigest({
    id,
    case_id: input.case_id,
    image_date: input.image_date,
    evidence_as_of: input.evidence_as_of,
    geometry_type: input.geometry_type,
    geometry: input.geometry,
    category: input.category,
    label: input.label,
    note: input.note,
    reviewer_id: input.reviewer_id,
    created_at: createdAt,
  });

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      INSERT INTO annotations (
        id, case_id, image_date, evidence_as_of, geometry_type,
        geometry_json, category, label, note, reviewer_id, created_at, archived
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id,
      input.case_id,
      input.image_date,
      input.evidence_as_of,
      input.geometry_type,
      JSON.stringify(input.geometry),
      input.category,
      input.label,
      input.note,
      input.reviewer_id,
      createdAt
    );

    const event = insertChainedEventInTx(db, {
      case_id: input.case_id,
      event_type: "annotation_created",
      reviewer_id: input.reviewer_id,
      created_at: createdAt,
      evidence_as_of: input.evidence_as_of,
      decision_action: null,
      reason_code: input.category,
      reason_label: input.label,
      note:
        input.note ||
        `Added ${input.geometry_type.toLowerCase()} map note on ${input.image_date} imagery.`,
      evidence_refs: [`imagery:${input.image_date}`, `annotation_sha256:${annotationDigest}`],
      annotation_ids: [id],
      expected_outcome: null,
      watchdog_rule: null,
      watchdog_payload: null,
      next_review_date: null,
    });

    const annRow = db
      .prepare("SELECT * FROM annotations WHERE id = ?")
      .get(id) as Record<string, unknown>;

    db.exec("COMMIT");
    return {
      annotation: rowToAnnotation(annRow),
      event,
    };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export interface WatchdogCheckResult {
  eligible: boolean;
  conflict?: boolean;
  read_only_preview?: boolean;
  active_decision_uuid?: string | null;
  reason?: string;
  idempotent: boolean;
  reopened: boolean;
  evaluation: WatchdogEvaluationPayload | null;
  event: ReviewEvent | null;
  events: ReviewEvent[];
  workflow: CaseWorkflowState;
}

/**
 * Authoritative, atomic, idempotent Watchdog check and persistence.
 * Runs inside BEGIN IMMEDIATE so concurrent identical requests cannot create
 * duplicate reopening events, evaluate a superseded decision, or fork the SHA-256 chain.
 */
export function runAndRecordWatchdogCheck(
  input: {
    caseData: CaseDetail;
    evaluationAsOf: string;
    expectedDecisionUuid?: string | null;
    triggeredBy?: string;
  },
  workspace: WorkspaceMode = "normal"
): WatchdogCheckResult {
  const db = getDb(workspace);
  const caseId = input.caseData.id;

  db.exec("BEGIN IMMEDIATE");
  try {
    const rawRows = db
      .prepare("SELECT * FROM review_events WHERE case_id = ? ORDER BY id ASC")
      .all(caseId) as Record<string, unknown>[];
    const events = rawRows.map(rowToEvent);
    const annCountRow = db
      .prepare("SELECT COUNT(*) as cnt FROM annotations WHERE case_id = ? AND archived = 0")
      .get(caseId) as { cnt: number };
    const annCount = Number(annCountRow?.cnt ?? 0);

    const currentWorkflow = projectCaseState(caseId, events, annCount);
    const latestDecision = currentWorkflow.latest_decision;

    // Optimistic concurrency check: reject if another reviewer recorded a newer decision
    if (
      input.expectedDecisionUuid &&
      latestDecision?.event_uuid !== input.expectedDecisionUuid
    ) {
      db.exec("COMMIT");
      return {
        eligible: false,
        conflict: true,
        active_decision_uuid: latestDecision?.event_uuid ?? null,
        reason:
          "A newer human decision was saved for this alert after your page loaded. Your view has been refreshed — please inspect the current decision and run Watchdog again.",
        idempotent: true,
        reopened: false,
        evaluation: null,
        event: null,
        events,
        workflow: currentWorkflow,
      };
    }

    if (!latestDecision || (latestDecision.decision_action !== "dismiss" && latestDecision.decision_action !== "hold")) {
      db.exec("COMMIT");
      return {
        eligible: false,
        active_decision_uuid: latestDecision?.event_uuid ?? null,
        reason:
          latestDecision?.decision_action === "escalate"
            ? "This alert is already flagged for investigation and is not being monitored for reopening."
            : "Record a dismissal or hold decision first so Watchdog knows what expectation to check.",
        idempotent: true,
        reopened: false,
        evaluation: null,
        event: null,
        events,
        workflow: currentWorkflow,
      };
    }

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

    const baselineAsOf = rule.baseline_as_of || latestDecision.evidence_as_of;
    const previousWatchdogForDecision = events.filter(
      (e) =>
        e.watchdog_payload?.evaluated_decision_uuid === latestDecision.event_uuid
    );

    const evaluation = evaluateWatchdog({
      caseData: input.caseData,
      decisionEvent: latestDecision,
      watchdogRule: rule,
      evaluationAsOf: input.evaluationAsOf,
      previousWatchdogEvents: previousWatchdogForDecision,
    });

    // Guard 0: Pre-decision or same-date checks are read-only previews and never overwrite
    // stored monitoring state or append events before the decision baseline.
    if (input.evaluationAsOf <= baselineAsOf) {
      db.exec("COMMIT");
      return {
        eligible: true,
        read_only_preview: true,
        active_decision_uuid: latestDecision.event_uuid,
        idempotent: true,
        reopened: false,
        evaluation,
        event: null,
        events,
        workflow: currentWorkflow,
      };
    }

    // Guard 1: If this decision already caused a reopening, never create a duplicate reopen event
    const existingReopen = previousWatchdogForDecision.find(
      (e) => e.event_type === "case_reopened"
    );
    if (existingReopen && evaluation.should_reopen) {
      db.exec("COMMIT");
      return {
        eligible: true,
        active_decision_uuid: latestDecision.event_uuid,
        idempotent: true,
        reopened: false,
        evaluation: existingReopen.watchdog_payload ?? evaluation,
        event: existingReopen,
        events,
        workflow: currentWorkflow,
      };
    }

    // Guard 1b: If the decision is already reopened and the user checks an earlier date,
    // return a read-only preview so we never regress stored state.
    if (existingReopen && input.evaluationAsOf < existingReopen.evidence_as_of) {
      db.exec("COMMIT");
      return {
        eligible: true,
        read_only_preview: true,
        active_decision_uuid: latestDecision.event_uuid,
        idempotent: true,
        reopened: false,
        evaluation,
        event: null,
        events,
        workflow: currentWorkflow,
      };
    }

    // Guard 2: Idempotent deduplication — if the exact same check fingerprint & outcome
    // was already recorded for this decision, do not spam duplicate DB rows
    const duplicateCheck = [...previousWatchdogForDecision]
      .reverse()
      .find(
        (e) =>
          e.watchdog_payload?.evidence_fingerprint === evaluation.evidence_fingerprint &&
          e.watchdog_payload?.outcome === evaluation.outcome &&
          e.watchdog_payload?.evaluation_as_of === evaluation.evaluation_as_of
      );
    if (duplicateCheck) {
      db.exec("COMMIT");
      return {
        eligible: true,
        active_decision_uuid: latestDecision.event_uuid,
        idempotent: true,
        reopened: false,
        evaluation: duplicateCheck.watchdog_payload ?? evaluation,
        event: duplicateCheck,
        events,
        workflow: currentWorkflow,
      };
    }

    const eventType: ReviewEvent["event_type"] = evaluation.should_reopen
      ? "case_reopened"
      : evaluation.outcome === "no_new_observations" ||
        evaluation.outcome === "no_new_usable_evidence"
      ? "watchdog_no_usable_evidence"
      : evaluation.outcome === "expectation_consistent"
      ? "watchdog_checked"
      : "watchdog_evidence_updated";

    const evidenceRefs: string[] = [
      ...evaluation.new_usable_optical_dates.map((d) => `optical:${d}`),
      ...evaluation.new_radar_dates.map((d) => `radar_pass:${d}`),
      `watchdog_rule:${evaluation.rule_version}`,
    ];

    const newEvent = insertChainedEventInTx(db, {
      case_id: caseId,
      event_type: eventType,
      reviewer_id: input.triggeredBy?.trim()
        ? `Watchdog (${input.triggeredBy.trim()})`
        : "Watchdog",
      evidence_as_of: input.evaluationAsOf,
      decision_action: null,
      reason_code: evaluation.outcome,
      reason_label: evaluation.plain_headline,
      note: evaluation.plain_summary,
      evidence_refs: evidenceRefs,
      annotation_ids: [],
      expected_outcome: evaluation.what_expected,
      watchdog_rule: rule,
      watchdog_payload: evaluation,
      next_review_date: evaluation.needs_another_check ? rule.check_after_date : null,
    });

    const updatedEvents = [...events, newEvent];
    const updatedWorkflow = projectCaseState(caseId, updatedEvents, annCount);

    db.exec("COMMIT");
    return {
      eligible: true,
      idempotent: false,
      reopened: eventType === "case_reopened",
      evaluation,
      event: newEvent,
      events: updatedEvents,
      workflow: updatedWorkflow,
    };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export interface DemoWorkspaceStats {
  workspace: "demo";
  event_count: number;
  decision_count: number;
  annotation_count: number;
  cases_touched: number;
  last_reset_at: string | null;
}

export function getDemoWorkspaceStats(): DemoWorkspaceStats {
  const db = getDb("demo");
  const evRow = db.prepare("SELECT COUNT(*) as c FROM review_events").get() as { c: number };
  const decRow = db
    .prepare("SELECT COUNT(*) as c FROM review_events WHERE decision_action IS NOT NULL")
    .get() as { c: number };
  const annRow = db.prepare("SELECT COUNT(*) as c FROM annotations").get() as { c: number };
  const caseRow = db
    .prepare(
      "SELECT COUNT(DISTINCT case_id) as c FROM (SELECT case_id FROM review_events UNION SELECT case_id FROM annotations)"
    )
    .get() as { c: number };
  const resetRow = db
    .prepare("SELECT value FROM schema_meta WHERE key = 'demo_last_reset_at'")
    .get() as { value: string } | undefined;

  return {
    workspace: "demo",
    event_count: Number(evRow?.c ?? 0),
    decision_count: Number(decRow?.c ?? 0),
    annotation_count: Number(annRow?.c ?? 0),
    cases_touched: Number(caseRow?.c ?? 0),
    last_reset_at: resetRow?.value ?? null,
  };
}

/**
 * Safely resets ONLY the isolated demonstration database inside an atomic transaction.
 * Normal workspace records are strictly untouched. If any step fails, ROLLBACK preserves
 * existing demonstration records.
 */
export function resetDemoWorkspace(): {
  cleared_events: number;
  cleared_annotations: number;
  reset_at: string;
} {
  const normalPath = resolveDbPath("normal");
  const demoPath = resolveDbPath("demo");
  // Re-verify canonical path & physical device/inode immediately before reset
  assertDistinctDbFiles(normalPath, demoPath);

  const db = getDb("demo");
  // Also re-verify after opening in case the file was just created or aliased
  assertDistinctDbFiles(normalPath, demoPath);
  const before = getDemoWorkspaceStats();
  const resetAt = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("DELETE FROM review_events;");
    db.exec("DELETE FROM annotations;");
    db.prepare(
      "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('demo_last_reset_at', ?)"
    ).run(resetAt);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return {
    cleared_events: before.event_count,
    cleared_annotations: before.annotation_count,
    reset_at: resetAt,
  };
}

export const DB_AUDIT_CHAIN_VERSION = AUDIT_CHAIN_VERSION;
