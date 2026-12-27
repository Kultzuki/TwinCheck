import type { CaseDetail, GeoJSONGeometry, ReviewAnnotation } from "./types";
import { buildReadableEvidenceCitations } from "./plain-language";

/**
 * Validates that a YYYY-MM-DD string represents an actual Gregorian calendar date
 * (rejecting invalid dates like 2025-02-30 or 2025-13-01).
 */
export function isValidIsoCalendarDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function getArchiveDateBounds(detail: CaseDetail): { minDate: string; maxDate: string } {
  const minDate = detail.timeline[0]?.as_of ?? detail.first_date;
  const maxDate = detail.defaults.as_of;
  return { minDate, maxDate };
}

function isValidWgs84Position(pos: unknown): pos is [number, number] {
  if (!Array.isArray(pos) || pos.length < 2) return false;
  const lon = pos[0];
  const lat = pos[1];
  return (
    typeof lon === "number" &&
    typeof lat === "number" &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Validates a WGS84 GeoJSON Point or Polygon geometry before persistence.
 */
export function validateAnnotationGeometry(
  geometry: unknown
): { valid: true; geometry: GeoJSONGeometry } | { valid: false; error: string } {
  if (!geometry || typeof geometry !== "object") {
    return { valid: false, error: "Annotation geometry must be a valid WGS84 GeoJSON Polygon or Point." };
  }
  const g = geometry as { type?: unknown; coordinates?: unknown };
  if (g.type === "Point") {
    if (!isValidWgs84Position(g.coordinates)) {
      return { valid: false, error: "Point coordinates must be valid finite WGS84 [longitude, latitude] numbers." };
    }
    return {
      valid: true,
      geometry: { type: "Point", coordinates: [g.coordinates[0], g.coordinates[1]] },
    };
  }
  if (g.type === "Polygon") {
    if (!Array.isArray(g.coordinates) || g.coordinates.length === 0) {
      return { valid: false, error: "Polygon must contain at least one coordinate ring." };
    }
    const cleanRings: Array<Array<[number, number]>> = [];
    for (const ring of g.coordinates) {
      if (!Array.isArray(ring) || ring.length < 4) {
        return { valid: false, error: "Each polygon ring must have at least 4 positions (closed ring)." };
      }
      const cleanRing: Array<[number, number]> = [];
      for (const pos of ring) {
        if (!isValidWgs84Position(pos)) {
          return { valid: false, error: "Polygon contains invalid or out-of-range WGS84 coordinates." };
        }
        cleanRing.push([pos[0], pos[1]]);
      }
      const first = cleanRing[0]!;
      const last = cleanRing[cleanRing.length - 1]!;
      if (first[0] !== last[0] || first[1] !== last[1]) {
        return { valid: false, error: "Polygon ring must be closed (first and last positions must match)." };
      }
      const distinct = new Set(cleanRing.slice(0, -1).map(([x, y]) => `${x},${y}`));
      if (distinct.size < 3) {
        return { valid: false, error: "Polygon ring must have at least 3 distinct vertices." };
      }
      cleanRings.push(cleanRing);
    }
    return {
      valid: true,
      geometry: { type: "Polygon", coordinates: cleanRings },
    };
  }
  return { valid: false, error: "Annotation geometry must be a valid WGS84 GeoJSON Polygon or Point." };
}

/**
 * Validates decision dates, evidence citations, and linked map annotations against the
 * exact dated checkpoint (`evidence_as_of`) to prevent future-evidence leakage and invalid refs.
 */
export function validateDecisionCheckpointBindings(params: {
  detail: CaseDetail;
  evidenceAsOf: string;
  nextReviewDate: string | null;
  evidenceRefs: string[];
  annotationIds: string[];
  caseAnnotations: ReviewAnnotation[];
}): { valid: true; step: CaseDetail["timeline"][number] } | { valid: false; error: string } {
  const { detail, evidenceAsOf, nextReviewDate, evidenceRefs, annotationIds, caseAnnotations } = params;

  if (!isValidIsoCalendarDate(evidenceAsOf)) {
    return { valid: false, error: "evidence_as_of must be a valid YYYY-MM-DD calendar date." };
  }

  const { minDate, maxDate } = getArchiveDateBounds(detail);
  if (evidenceAsOf < minDate || evidenceAsOf > maxDate) {
    return {
      valid: false,
      error: `evidence_as_of (${evidenceAsOf}) must fall within the archived evidence window (${minDate} to ${maxDate}).`,
    };
  }

  if (nextReviewDate !== null) {
    if (!isValidIsoCalendarDate(nextReviewDate)) {
      return { valid: false, error: "next_review_date must be a valid YYYY-MM-DD calendar date." };
    }
    if (nextReviewDate <= evidenceAsOf) {
      return {
        valid: false,
        error: `Follow-up check date (${nextReviewDate}) must be strictly after the reviewed evidence date (${evidenceAsOf}).`,
      };
    }
  }

  const step = [...detail.timeline].reverse().find((s) => s.as_of <= evidenceAsOf);
  if (!step) {
    return { valid: false, error: `No archived timeline checkpoint exists on or before ${evidenceAsOf}.` };
  }

  // Validate evidence_refs against the exact permitted citation set for this dated checkpoint
  const permittedRefs = new Set(
    buildReadableEvidenceCitations(detail, step).map((c) => c.id)
  );
  const invalidRefs = evidenceRefs.filter((ref) => !permittedRefs.has(ref));
  if (invalidRefs.length > 0) {
    return {
      valid: false,
      error: `Selected evidence reference(s) are not available for evidence as of ${evidenceAsOf}: ${invalidRefs.join(", ")}. Please reconfirm your citations for the active date.`,
    };
  }

  // Validate linked annotations belong to this case/workspace and do not reference future imagery
  const annById = new Map(caseAnnotations.filter((a) => !a.archived).map((a) => [a.id, a]));
  for (const annId of annotationIds) {
    const ann = annById.get(annId);
    if (!ann) {
      return {
        valid: false,
        error: `Linked map note (${annId}) does not exist in this case and workspace.`,
      };
    }
    if (ann.image_date > evidenceAsOf || ann.evidence_as_of > evidenceAsOf) {
      return {
        valid: false,
        error: `Linked map note "${ann.label}" (${ann.image_date}) postdates the reviewed evidence cutoff (${evidenceAsOf}) and cannot be attached to an earlier decision.`,
      };
    }
  }

  return { valid: true, step };
}

/**
 * Validates annotation dates against the archived case observation schedule.
 */
export function validateAnnotationDates(params: {
  detail: CaseDetail;
  imageDate: string;
  evidenceAsOf: string;
}): { valid: true } | { valid: false; error: string } {
  const { detail, imageDate, evidenceAsOf } = params;
  if (!isValidIsoCalendarDate(imageDate)) {
    return { valid: false, error: "image_date must be a valid YYYY-MM-DD calendar date." };
  }
  if (!isValidIsoCalendarDate(evidenceAsOf)) {
    return { valid: false, error: "evidence_as_of must be a valid YYYY-MM-DD calendar date." };
  }
  const { minDate, maxDate } = getArchiveDateBounds(detail);
  if (evidenceAsOf < minDate || evidenceAsOf > maxDate) {
    return {
      valid: false,
      error: `evidence_as_of (${evidenceAsOf}) must fall within the archived evidence window (${minDate} to ${maxDate}).`,
    };
  }
  const obs = detail.observations.find((o) => o.date === imageDate);
  if (!obs) {
    return {
      valid: false,
      error: `No archived satellite observation exists for image_date ${imageDate} on case ${detail.id}.`,
    };
  }
  if (obs.date > evidenceAsOf || obs.known_date > evidenceAsOf) {
    return {
      valid: false,
      error: `Satellite image ${imageDate} (available ${obs.known_date}) was not yet available on ${evidenceAsOf}.`,
    };
  }
  return { valid: true };
}
