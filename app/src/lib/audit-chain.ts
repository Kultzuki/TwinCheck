import crypto from "node:crypto";
import type { ReviewAnnotation, ReviewEvent } from "./types";

/**
 * Version identifier for TwinCheck's canonical event hash-chain specification.
 * Per-case SHA-256 chain: each event commits to all meaningful protected fields
 * plus the previous event's SHA-256 hash (or "GENESIS" for the first event).
 */
export const AUDIT_CHAIN_VERSION = "twincheck-audit/1.0";
export const GENESIS_PREV_HASH = "GENESIS";

/**
 * Deterministic canonical JSON serialization:
 * - Object keys sorted lexicographically by UTF-16 code unit (standard JS sort)
 * - Undefined object properties omitted (matching JSON.stringify)
 * - Arrays preserve element order
 * - Null serialized explicitly as "null"
 * - Numbers serialized cleanly (normalizing -0 to 0; non-finite numbers as null)
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "null";
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((item) => (item === undefined ? "null" : canonicalizeJson(item))).join(",") + "]";
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`);
    return "{" + entries.join(",") + "}";
  }
  return "null";
}

export interface HashableEventFields {
  event_uuid: string;
  case_id: string;
  event_type: ReviewEvent["event_type"];
  reviewer_id: string;
  created_at: string;
  evidence_as_of: string;
  decision_action: ReviewEvent["decision_action"];
  reason_code: string | null;
  reason_label: string | null;
  note: string;
  evidence_refs: string[];
  annotation_ids: string[];
  expected_outcome: string | null;
  watchdog_rule: ReviewEvent["watchdog_rule"];
  watchdog_payload?: ReviewEvent["watchdog_payload"];
  next_review_date: string | null;
  prev_event_hash: string;
}

/**
 * Extracts the exact protected payload hashed for each review event.
 * Explicitly excludes `event_hash` itself and local DB row `id`.
 */
export function buildCanonicalEventObject(fields: HashableEventFields): Record<string, unknown> {
  return {
    chain_version: AUDIT_CHAIN_VERSION,
    event_uuid: fields.event_uuid,
    case_id: fields.case_id,
    event_type: fields.event_type,
    reviewer_id: fields.reviewer_id,
    created_at: fields.created_at,
    evidence_as_of: fields.evidence_as_of,
    decision_action: fields.decision_action ?? null,
    reason_code: fields.reason_code ?? null,
    reason_label: fields.reason_label ?? null,
    note: fields.note,
    evidence_refs: Array.isArray(fields.evidence_refs) ? fields.evidence_refs : [],
    annotation_ids: Array.isArray(fields.annotation_ids) ? fields.annotation_ids : [],
    expected_outcome: fields.expected_outcome ?? null,
    watchdog_rule: fields.watchdog_rule ?? null,
    watchdog_payload: fields.watchdog_payload ?? null,
    next_review_date: fields.next_review_date ?? null,
    prev_event_hash: fields.prev_event_hash,
  };
}

/**
 * Computes the deterministic SHA-256 hex digest of an event's canonical representation.
 */
export function computeEventHash(fields: HashableEventFields): string {
  const canonical = canonicalizeJson(buildCanonicalEventObject(fields));
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * Computes a deterministic SHA-256 digest over an arbitrary object (used for annotation content commitments).
 */
export function computeContentDigest(value: unknown): string {
  return crypto.createHash("sha256").update(canonicalizeJson(value), "utf8").digest("hex");
}

export type AuditInconsistencyType =
  | "none"
  | "empty_history"
  | "legacy_unhashed"
  | "missing_required_field"
  | "invalid_genesis_link"
  | "broken_chain_link"
  | "content_hash_mismatch"
  | "case_id_mismatch"
  | "reference_hash_mismatch"
  | "reference_count_mismatch"
  | "annotation_missing"
  | "annotation_hash_mismatch";

export interface AnnotationVerificationSummary {
  checked: boolean;
  total_linked: number;
  verified: number;
  missing: number;
  mismatched: number;
  legacy_without_digest: number;
  note: string;
}

export interface AuditVerificationResult {
  valid: boolean;
  status: "verified" | "empty" | "tampered" | "unverified_legacy" | "invalid_format";
  headline: string;
  summary: string;
  chain_version: string;
  events_checked: number;
  case_id: string | null;
  final_chain_hash: string | null;
  first_failing_event_number: number | null; // 1-indexed for humans
  first_failing_event_uuid: string | null;
  inconsistency_type: AuditInconsistencyType;
  inconsistency_detail: string | null;
  trusted_reference_supplied: boolean;
  trusted_reference_matched: boolean | null;
  annotation_verification: AnnotationVerificationSummary;
  verification_scope: string;
  what_this_proves: string;
  what_this_cannot_prove: string;
}

export interface VerifyOptions {
  expectedCaseId?: string | null;
  expectedFinalHash?: string | null;
  expectedEventCount?: number | null;
  annotations?: ReviewAnnotation[] | null;
}

const VERIFICATION_SCOPE_WITH_ANNOTATIONS =
  "Covers the ordered per-case review_history event chain (decisions, reasons, explanations, expected outcomes, evidence references, Watchdog evaluations, reopening records) AND verifies linked map-note annotation records (coordinates, categories, labels, and notes) against their saved SHA-256 content commitments. External case imagery and static map metadata outside review_history are not hashed by this chain.";

const VERIFICATION_SCOPE_EVENTS_ONLY =
  "Covers the ordered per-case review_history event chain only (decisions, reasons, explanations, expected outcomes, evidence references, Watchdog evaluations, and reopening records). Linked map-note annotation record contents were not supplied and remain UNCHECKED in this verification.";

const WHAT_THIS_PROVES =
  "Every recorded review event matches its saved SHA-256 integrity hash and links continuously to the preceding event, showing no individual event was edited, reordered, or deleted inside the chain.";

const WHAT_THIS_CANNOT_PROVE =
  "A locally stored SHA-256 chain cannot by itself prevent someone with full file or database write access from rewriting the entire history and recomputing every hash—unless you also compare the final chain reference and event count against a separately saved trusted copy.";

export function computeAnnotationContentDigest(ann: ReviewAnnotation): string {
  return computeContentDigest({
    id: ann.id,
    case_id: ann.case_id,
    image_date: ann.image_date,
    evidence_as_of: ann.evidence_as_of,
    geometry_type: ann.geometry_type,
    geometry: ann.geometry,
    category: ann.category,
    label: ann.label,
    note: ann.note,
    reviewer_id: ann.reviewer_id,
    created_at: ann.created_at,
  });
}

function emptyAnnotationSummary(checked: boolean): AnnotationVerificationSummary {
  return {
    checked,
    total_linked: 0,
    verified: 0,
    missing: 0,
    mismatched: 0,
    legacy_without_digest: 0,
    note: checked
      ? "No linked map-note events in this history."
      : "Linked map-note records were not supplied; annotation coordinates and text were not checked.",
  };
}

/**
 * Independently recomputes and verifies a per-case hash-linked event chain.
 * Never trusts status flags supplied by an export file.
 */
export function verifyEventChain(
  events: ReviewEvent[],
  options: VerifyOptions = {}
): AuditVerificationResult {
  const expectedFinalHash = options.expectedFinalHash?.trim() || null;
  const expectedEventCount =
    typeof options.expectedEventCount === "number" && Number.isFinite(options.expectedEventCount)
      ? options.expectedEventCount
      : null;
  const trustedRefSupplied = Boolean(expectedFinalHash || expectedEventCount !== null);
  const annotationsSupplied = Array.isArray(options.annotations);
  const verificationScope = annotationsSupplied
    ? VERIFICATION_SCOPE_WITH_ANNOTATIONS
    : VERIFICATION_SCOPE_EVENTS_ONLY;
  const defaultAnnSummary = emptyAnnotationSummary(annotationsSupplied);

  if (!Array.isArray(events)) {
    return {
      valid: false,
      status: "invalid_format",
      headline: "Could not verify file",
      summary: "The supplied review history is not a valid list of events.",
      chain_version: AUDIT_CHAIN_VERSION,
      events_checked: 0,
      case_id: options.expectedCaseId ?? null,
      final_chain_hash: null,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "missing_required_field",
      inconsistency_detail: "review_history must be an array.",
      trusted_reference_supplied: trustedRefSupplied,
      trusted_reference_matched: trustedRefSupplied ? false : null,
      annotation_verification: defaultAnnSummary,
      verification_scope: verificationScope,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  if (events.length === 0) {
    if (trustedRefSupplied && (expectedEventCount !== 0 || expectedFinalHash)) {
      return {
        valid: false,
        status: "tampered",
        headline: "Changes detected",
        summary: "The history is empty, which does not match your saved trusted reference.",
        chain_version: AUDIT_CHAIN_VERSION,
        events_checked: 0,
        case_id: options.expectedCaseId ?? null,
        final_chain_hash: null,
        first_failing_event_number: null,
        first_failing_event_uuid: null,
        inconsistency_type: "reference_count_mismatch",
        inconsistency_detail: `Expected ${expectedEventCount ?? "non-zero"} events matching reference hash, but found 0.`,
        trusted_reference_supplied: true,
        trusted_reference_matched: false,
        annotation_verification: defaultAnnSummary,
        verification_scope: verificationScope,
        what_this_proves: WHAT_THIS_PROVES,
        what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
      };
    }
    return {
      valid: true,
      status: "empty",
      headline: "No review events recorded yet",
      summary: "There are no saved decisions, map notes, or Watchdog checks to verify for this alert yet.",
      chain_version: AUDIT_CHAIN_VERSION,
      events_checked: 0,
      case_id: options.expectedCaseId ?? null,
      final_chain_hash: null,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "empty_history",
      inconsistency_detail: null,
      trusted_reference_supplied: trustedRefSupplied,
      trusted_reference_matched: trustedRefSupplied ? true : null,
      annotation_verification: defaultAnnSummary,
      verification_scope: verificationScope,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  let expectedPrevHash = GENESIS_PREV_HASH;
  let inferredCaseId: string | null = options.expectedCaseId ?? null;
  const annById = new Map<string, ReviewAnnotation>(
    annotationsSupplied ? options.annotations!.map((a) => [a.id, a]) : []
  );
  const annSummary: AnnotationVerificationSummary = {
    checked: annotationsSupplied,
    total_linked: 0,
    verified: 0,
    missing: 0,
    mismatched: 0,
    legacy_without_digest: 0,
    note: "",
  };

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const eventNum = i + 1;

    if (!ev || typeof ev !== "object" || !ev.event_uuid || !ev.case_id || !ev.event_type || !ev.created_at) {
      return {
        valid: false,
        status: "invalid_format",
        headline: "Incomplete event record",
        summary: `Event ${eventNum} is missing required fields and cannot be verified.`,
        chain_version: AUDIT_CHAIN_VERSION,
        events_checked: i,
        case_id: inferredCaseId,
        final_chain_hash: i > 0 ? events[i - 1]?.event_hash ?? null : null,
        first_failing_event_number: eventNum,
        first_failing_event_uuid: ev?.event_uuid ?? null,
        inconsistency_type: "missing_required_field",
        inconsistency_detail: `Event ${eventNum} is missing one or more required identifiers (event_uuid, case_id, event_type, created_at).`,
        trusted_reference_supplied: trustedRefSupplied,
        trusted_reference_matched: trustedRefSupplied ? false : null,
        annotation_verification: defaultAnnSummary,
        verification_scope: verificationScope,
        what_this_proves: WHAT_THIS_PROVES,
        what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
      };
    }

    if (!inferredCaseId) {
      inferredCaseId = ev.case_id;
    } else if (ev.case_id !== inferredCaseId) {
      return {
        valid: false,
        status: "tampered",
        headline: "Changes detected",
        summary: `Event ${eventNum} belongs to a different alert (${ev.case_id}) than the rest of this history (${inferredCaseId}).`,
        chain_version: AUDIT_CHAIN_VERSION,
        events_checked: eventNum,
        case_id: inferredCaseId,
        final_chain_hash: ev.event_hash ?? null,
        first_failing_event_number: eventNum,
        first_failing_event_uuid: ev.event_uuid,
        inconsistency_type: "case_id_mismatch",
        inconsistency_detail: `Expected case_id=${inferredCaseId}, found ${ev.case_id}.`,
        trusted_reference_supplied: trustedRefSupplied,
        trusted_reference_matched: trustedRefSupplied ? false : null,
        annotation_verification: defaultAnnSummary,
        verification_scope: verificationScope,
        what_this_proves: WHAT_THIS_PROVES,
        what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
      };
    }

    if (!ev.event_hash || !ev.prev_event_hash) {
      return {
        valid: false,
        status: "unverified_legacy",
        headline: "Integrity records missing",
        summary: `Event ${eventNum} does not have a saved integrity hash (for example, from an older unhashed export before Phase 5).`,
        chain_version: AUDIT_CHAIN_VERSION,
        events_checked: eventNum,
        case_id: inferredCaseId,
        final_chain_hash: null,
        first_failing_event_number: eventNum,
        first_failing_event_uuid: ev.event_uuid,
        inconsistency_type: "legacy_unhashed",
        inconsistency_detail: `Event ${eventNum} (${ev.event_uuid}) has null prev_event_hash or event_hash.`,
        trusted_reference_supplied: trustedRefSupplied,
        trusted_reference_matched: trustedRefSupplied ? false : null,
        annotation_verification: defaultAnnSummary,
        verification_scope: verificationScope,
        what_this_proves: WHAT_THIS_PROVES,
        what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
      };
    }

    if (ev.prev_event_hash !== expectedPrevHash) {
      const isGenesis = i === 0;
      return {
        valid: false,
        status: "tampered",
        headline: "Changes detected",
        summary: isGenesis
          ? `Event 1 does not start a valid integrity chain (its starting link has been altered or an earlier event was removed).`
          : `The link between event ${eventNum - 1} and event ${eventNum} is broken. Events may have been reordered, inserted, or deleted.`,
        chain_version: AUDIT_CHAIN_VERSION,
        events_checked: eventNum,
        case_id: inferredCaseId,
        final_chain_hash: events[events.length - 1]?.event_hash ?? null,
        first_failing_event_number: eventNum,
        first_failing_event_uuid: ev.event_uuid,
        inconsistency_type: isGenesis ? "invalid_genesis_link" : "broken_chain_link",
        inconsistency_detail: `Expected prev_event_hash=${expectedPrevHash.slice(0, 16)}…, found ${ev.prev_event_hash.slice(0, 16)}….`,
        trusted_reference_supplied: trustedRefSupplied,
        trusted_reference_matched: trustedRefSupplied ? false : null,
        annotation_verification: defaultAnnSummary,
        verification_scope: verificationScope,
        what_this_proves: WHAT_THIS_PROVES,
        what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
      };
    }

    const recomputed = computeEventHash({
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
      prev_event_hash: ev.prev_event_hash,
    });

    if (recomputed !== ev.event_hash) {
      return {
        valid: false,
        status: "tampered",
        headline: "Changes detected",
        summary: `The recorded information for event ${eventNum} no longer matches its saved integrity record.`,
        chain_version: AUDIT_CHAIN_VERSION,
        events_checked: eventNum,
        case_id: inferredCaseId,
        final_chain_hash: events[events.length - 1]?.event_hash ?? null,
        first_failing_event_number: eventNum,
        first_failing_event_uuid: ev.event_uuid,
        inconsistency_type: "content_hash_mismatch",
        inconsistency_detail: `Recomputed SHA-256 (${recomputed.slice(0, 16)}…) does not match stored event_hash (${ev.event_hash.slice(0, 16)}…).`,
        trusted_reference_supplied: trustedRefSupplied,
        trusted_reference_matched: trustedRefSupplied ? false : null,
        annotation_verification: defaultAnnSummary,
        verification_scope: verificationScope,
        what_this_proves: WHAT_THIS_PROVES,
        what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
      };
    }

    // Verify linked map-note record contents against the stored annotation_sha256 commitment
    if (ev.event_type === "annotation_created" && Array.isArray(ev.annotation_ids) && ev.annotation_ids.length > 0) {
      annSummary.total_linked += ev.annotation_ids.length;
      if (annotationsSupplied) {
        const digestRef = (ev.evidence_refs ?? []).find((r) => r.startsWith("annotation_sha256:"));
        const storedDigest = digestRef ? digestRef.slice("annotation_sha256:".length).trim() : null;
        for (const annId of ev.annotation_ids) {
          const ann = annById.get(annId);
          if (!ann) {
            annSummary.missing += 1;
            annSummary.note = `Linked map note ${annId} referenced by event ${eventNum} is missing from stored/exported annotations.`;
            return {
              valid: false,
              status: "tampered",
              headline: "Changes detected",
              summary: `Map note referenced by event ${eventNum} is missing from the annotation records.`,
              chain_version: AUDIT_CHAIN_VERSION,
              events_checked: eventNum,
              case_id: inferredCaseId,
              final_chain_hash: events[events.length - 1]?.event_hash ?? null,
              first_failing_event_number: eventNum,
              first_failing_event_uuid: ev.event_uuid,
              inconsistency_type: "annotation_missing",
              inconsistency_detail: annSummary.note,
              trusted_reference_supplied: trustedRefSupplied,
              trusted_reference_matched: trustedRefSupplied ? false : null,
              annotation_verification: annSummary,
              verification_scope: verificationScope,
              what_this_proves: WHAT_THIS_PROVES,
              what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
            };
          }
          if (!storedDigest) {
            annSummary.legacy_without_digest += 1;
            continue;
          }
          const recomputedAnnDigest = computeAnnotationContentDigest(ann);
          if (recomputedAnnDigest !== storedDigest) {
            annSummary.mismatched += 1;
            annSummary.note = `Map note "${ann.label}" (${annId}) content or coordinates no longer match its saved SHA-256 commitment.`;
            return {
              valid: false,
              status: "tampered",
              headline: "Changes detected",
              summary: `The saved coordinates or text of map note "${ann.label}" (event ${eventNum}) no longer match its integrity digest.`,
              chain_version: AUDIT_CHAIN_VERSION,
              events_checked: eventNum,
              case_id: inferredCaseId,
              final_chain_hash: events[events.length - 1]?.event_hash ?? null,
              first_failing_event_number: eventNum,
              first_failing_event_uuid: ev.event_uuid,
              inconsistency_type: "annotation_hash_mismatch",
              inconsistency_detail: `Expected annotation digest ${storedDigest.slice(0, 16)}…, recomputed ${recomputedAnnDigest.slice(0, 16)}… for annotation ${annId}.`,
              trusted_reference_supplied: trustedRefSupplied,
              trusted_reference_matched: trustedRefSupplied ? false : null,
              annotation_verification: annSummary,
              verification_scope: verificationScope,
              what_this_proves: WHAT_THIS_PROVES,
              what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
            };
          }
          annSummary.verified += 1;
        }
      }
    }

    expectedPrevHash = ev.event_hash;
  }

  if (!annotationsSupplied) {
    annSummary.note =
      annSummary.total_linked > 0
        ? `${annSummary.total_linked} linked map-note event(s) were found, but separate annotation records were not supplied and remain unchecked.`
        : "Separate annotation records were not supplied (event-list-only verification).";
  } else if (annSummary.total_linked === 0) {
    annSummary.note = "No linked map-note events in this history.";
  } else if (annSummary.legacy_without_digest > 0) {
    annSummary.note = `Verified ${annSummary.verified} map note(s); ${annSummary.legacy_without_digest} legacy map note(s) lacked a content digest and could not be content-verified.`;
  } else {
    annSummary.note = `All ${annSummary.verified} linked map-note record(s) matched their saved SHA-256 commitments.`;
  }

  const finalHash = events[events.length - 1]!.event_hash!;

  // Optional comparison against a separately retained trusted reference
  if (expectedEventCount !== null && events.length !== expectedEventCount) {
    return {
      valid: false,
      status: "tampered",
      headline: "Does not match your saved reference",
      summary: `The internal chain of ${events.length} event${events.length === 1 ? "" : "s"} is consistent, but your saved reference expected ${expectedEventCount} event${expectedEventCount === 1 ? "" : "s"} (trailing events may have been deleted or added).`,
      chain_version: AUDIT_CHAIN_VERSION,
      events_checked: events.length,
      case_id: inferredCaseId,
      final_chain_hash: finalHash,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "reference_count_mismatch",
      inconsistency_detail: `Expected ${expectedEventCount} events, found ${events.length}.`,
      trusted_reference_supplied: true,
      trusted_reference_matched: false,
      annotation_verification: annSummary,
      verification_scope: verificationScope,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  if (expectedFinalHash && finalHash.toLowerCase() !== expectedFinalHash.toLowerCase()) {
    return {
      valid: false,
      status: "tampered",
      headline: "Does not match your saved reference",
      summary: `The internal chain of ${events.length} event${events.length === 1 ? "" : "s"} is self-consistent, but its final integrity reference does not match the trusted reference you provided (the history may have been rewritten).`,
      chain_version: AUDIT_CHAIN_VERSION,
      events_checked: events.length,
      case_id: inferredCaseId,
      final_chain_hash: finalHash,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "reference_hash_mismatch",
      inconsistency_detail: `Expected final hash ${expectedFinalHash.slice(0, 16)}…, found ${finalHash.slice(0, 16)}….`,
      trusted_reference_supplied: true,
      trusted_reference_matched: false,
      annotation_verification: annSummary,
      verification_scope: verificationScope,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  const annNoteSuffix =
    !annotationsSupplied && annSummary.total_linked > 0
      ? " Note: separate map-note coordinates/text were not supplied and were not verified."
      : annSummary.legacy_without_digest > 0
      ? ` Note: ${annSummary.legacy_without_digest} legacy map note(s) lacked content digests.`
      : "";

  return {
    valid: true,
    status: "verified",
    headline: "Review history verified",
    summary:
      (trustedRefSupplied
        ? `All ${events.length} recorded event${events.length === 1 ? "" : "s"} are correctly linked and match your separately saved trusted reference. No changes were detected.`
        : `All ${events.length} recorded event${events.length === 1 ? "" : "s"} are correctly linked. No changes were detected in the verified history.`) +
      annNoteSuffix,
    chain_version: AUDIT_CHAIN_VERSION,
    events_checked: events.length,
    case_id: inferredCaseId,
    final_chain_hash: finalHash,
    first_failing_event_number: null,
    first_failing_event_uuid: null,
    inconsistency_type: "none",
    inconsistency_detail: null,
    trusted_reference_supplied: trustedRefSupplied,
    trusted_reference_matched: trustedRefSupplied ? true : null,
    annotation_verification: annSummary,
    verification_scope: verificationScope,
    what_this_proves: WHAT_THIS_PROVES,
    what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
  };
}

/**
 * Parses and validates an uploaded TwinCheck JSON export (or raw event list)
 * and runs independent SHA-256 verification without touching the database.
 */
export function verifyExportedJson(
  rawInput: unknown,
  options: VerifyOptions = {}
): AuditVerificationResult {
  if (!rawInput || typeof rawInput !== "object") {
    return {
      valid: false,
      status: "invalid_format",
      headline: "Could not read exported file",
      summary: "The uploaded file is not a valid TwinCheck JSON case report.",
      chain_version: AUDIT_CHAIN_VERSION,
      events_checked: 0,
      case_id: null,
      final_chain_hash: null,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "missing_required_field",
      inconsistency_detail: "Root JSON value must be an object or array.",
      trusted_reference_supplied: Boolean(options.expectedFinalHash || options.expectedEventCount != null),
      trusted_reference_matched: null,
      annotation_verification: emptyAnnotationSummary(false),
      verification_scope: VERIFICATION_SCOPE_EVENTS_ONLY,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  if (Array.isArray(rawInput)) {
    return verifyEventChain(rawInput as ReviewEvent[], {
      ...options,
      annotations: options.annotations ?? null,
    });
  }

  const obj = rawInput as Record<string, unknown>;
  const auditMeta = obj.audit_integrity as Record<string, unknown> | undefined;
  if (
    auditMeta?.chain_version &&
    auditMeta.chain_version !== AUDIT_CHAIN_VERSION
  ) {
    return {
      valid: false,
      status: "invalid_format",
      headline: "Unsupported audit chain version",
      summary: `This file uses audit chain version "${String(auditMeta.chain_version)}", which is not supported by this verifier (${AUDIT_CHAIN_VERSION}).`,
      chain_version: String(auditMeta.chain_version),
      events_checked: 0,
      case_id: (obj.case as Record<string, unknown> | undefined)?.id as string | null ?? null,
      final_chain_hash: null,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "missing_required_field",
      inconsistency_detail: `Unsupported chain_version: ${String(auditMeta.chain_version)}.`,
      trusted_reference_supplied: Boolean(options.expectedFinalHash || options.expectedEventCount != null),
      trusted_reference_matched: null,
      annotation_verification: emptyAnnotationSummary(false),
      verification_scope: VERIFICATION_SCOPE_EVENTS_ONLY,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  if (!Array.isArray(obj.review_history)) {
    return {
      valid: false,
      status: "invalid_format",
      headline: "Missing review history",
      summary: "This JSON file does not contain a review_history array.",
      chain_version: AUDIT_CHAIN_VERSION,
      events_checked: 0,
      case_id: (obj.case as Record<string, unknown> | undefined)?.id as string | null ?? null,
      final_chain_hash: null,
      first_failing_event_number: null,
      first_failing_event_uuid: null,
      inconsistency_type: "missing_required_field",
      inconsistency_detail: "Missing review_history array in exported JSON.",
      trusted_reference_supplied: Boolean(options.expectedFinalHash || options.expectedEventCount != null),
      trusted_reference_matched: null,
      annotation_verification: emptyAnnotationSummary(false),
      verification_scope: VERIFICATION_SCOPE_EVENTS_ONLY,
      what_this_proves: WHAT_THIS_PROVES,
      what_this_cannot_prove: WHAT_THIS_CANNOT_PROVE,
    };
  }

  const caseObj = obj.case as Record<string, unknown> | undefined;
  const expectedCaseId =
    options.expectedCaseId ??
    (typeof caseObj?.id === "string" ? caseObj.id : null);
  const exportedAnnotations = Array.isArray(obj.annotations)
    ? (obj.annotations as ReviewAnnotation[])
    : options.annotations ?? null;

  return verifyEventChain(obj.review_history as ReviewEvent[], {
    ...options,
    expectedCaseId,
    annotations: exportedAnnotations,
  });
}
