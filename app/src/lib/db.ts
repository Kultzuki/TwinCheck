import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  AnnotationCategory,
  CaseWorkflowState,
  DecisionAction,
  GeoJSONGeometry,
  ReviewAnnotation,
  ReviewEvent,
  WatchdogRule,
  WorkflowStatus,
} from "./types";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = process.env.TWINCHECK_DB_PATH || path.join(DB_DIR, "twincheck.db");

let cachedDb: DatabaseSync | null = null;

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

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
}

export function getDb(): DatabaseSync {
  if (cachedDb) return cachedDb;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  initSchema(db);
  cachedDb = db;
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

export function listEventsForCase(caseId: string): ReviewEvent[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM review_events WHERE case_id = ? ORDER BY id ASC")
    .all(caseId) as Record<string, unknown>[];
  return rows.map(rowToEvent);
}

export function listAllEvents(): ReviewEvent[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM review_events ORDER BY id DESC")
    .all() as Record<string, unknown>[];
  return rows.map(rowToEvent);
}

export function listAnnotationsForCase(caseId: string): ReviewAnnotation[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM annotations WHERE case_id = ? ORDER BY created_at ASC")
    .all(caseId) as Record<string, unknown>[];
  return rows.map(rowToAnnotation);
}

export function listAllAnnotations(): ReviewAnnotation[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM annotations WHERE archived = 0 ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map(rowToAnnotation);
}

export function getAllCaseStates(): Record<string, CaseWorkflowState> {
  const db = getDb();
  const events = db
    .prepare("SELECT * FROM review_events ORDER BY id ASC")
    .all() as Record<string, unknown>[];
  const annCounts = db
    .prepare("SELECT case_id, COUNT(*) as cnt FROM annotations WHERE archived = 0 GROUP BY case_id")
    .all() as Array<{ case_id: string; cnt: number }>;

  const annMap = new Map<string, number>();
  for (const r of annCounts) annMap.set(String(r.case_id), Number(r.cnt));

  const states: Record<string, CaseWorkflowState> = {};

  for (const raw of events) {
    const ev = rowToEvent(raw);
    const prev = states[ev.case_id] ?? {
      case_id: ev.case_id,
      status: "pending" as WorkflowStatus,
      latest_decision: null,
      next_review_date: null,
      updated_at: null,
      event_count: 0,
      annotation_count: annMap.get(ev.case_id) ?? 0,
    };
    prev.event_count += 1;
    prev.updated_at = ev.created_at;
    if (ev.decision_action) {
      prev.status =
        ev.decision_action === "escalate"
          ? "escalated"
          : ev.decision_action === "dismiss"
          ? "dismissed"
          : "hold";
      prev.latest_decision = ev;
      prev.next_review_date = ev.next_review_date;
    }
    states[ev.case_id] = prev;
  }

  for (const [cid, cnt] of annMap.entries()) {
    if (!states[cid]) {
      states[cid] = {
        case_id: cid,
        status: "pending",
        latest_decision: null,
        next_review_date: null,
        updated_at: null,
        event_count: 0,
        annotation_count: cnt,
      };
    }
  }

  return states;
}

export function recordDecision(input: {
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
}): ReviewEvent {
  const db = getDb();
  const eventUuid = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const eventType =
    input.action === "escalate"
      ? "decision_escalate"
      : input.action === "dismiss"
      ? "decision_dismiss"
      : "decision_hold";

  const stmt = db.prepare(`
    INSERT INTO review_events (
      event_uuid, case_id, event_type, reviewer_id, created_at,
      evidence_as_of, decision_action, reason_code, reason_label, note,
      evidence_refs_json, annotation_ids_json, expected_outcome,
      watchdog_rule_json, next_review_date, prev_event_hash, event_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
  `);

  const res = stmt.run(
    eventUuid,
    input.case_id,
    eventType,
    input.reviewer_id,
    createdAt,
    input.evidence_as_of,
    input.action,
    input.reason_code,
    input.reason_label,
    input.note,
    JSON.stringify(input.evidence_refs),
    JSON.stringify(input.annotation_ids),
    input.expected_outcome,
    input.watchdog_rule ? JSON.stringify(input.watchdog_rule) : null,
    input.next_review_date
  );

  const row = db
    .prepare("SELECT * FROM review_events WHERE id = ?")
    .get(Number(res.lastInsertRowid)) as Record<string, unknown>;
  return rowToEvent(row);
}

export function createAnnotation(input: {
  case_id: string;
  image_date: string;
  evidence_as_of: string;
  geometry_type: "Polygon" | "Point";
  geometry: GeoJSONGeometry;
  category: AnnotationCategory;
  label: string;
  note: string;
  reviewer_id: string;
}): { annotation: ReviewAnnotation; event: ReviewEvent } {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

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

  // Append an audit event recording the annotation so full review history captures it
  const eventUuid = crypto.randomUUID();
  const evRes = db.prepare(`
    INSERT INTO review_events (
      event_uuid, case_id, event_type, reviewer_id, created_at,
      evidence_as_of, decision_action, reason_code, reason_label, note,
      evidence_refs_json, annotation_ids_json, expected_outcome,
      watchdog_rule_json, next_review_date, prev_event_hash, event_hash
    ) VALUES (?, ?, 'annotation_created', ?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL)
  `).run(
    eventUuid,
    input.case_id,
    input.reviewer_id,
    createdAt,
    input.evidence_as_of,
    input.category,
    input.label,
    input.note || `Added ${input.geometry_type.toLowerCase()} annotation on ${input.image_date} imagery.`,
    JSON.stringify([`imagery:${input.image_date}`]),
    JSON.stringify([id])
  );

  const annRow = db.prepare("SELECT * FROM annotations WHERE id = ?").get(id) as Record<string, unknown>;
  const evRow = db
    .prepare("SELECT * FROM review_events WHERE id = ?")
    .get(Number(evRes.lastInsertRowid)) as Record<string, unknown>;

  return {
    annotation: rowToAnnotation(annRow),
    event: rowToEvent(evRow),
  };
}
