import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { createAnnotation, getAllCaseStates, listAnnotationsForCase, listEventsForCase } from "@/lib/db";
import { ANNOTATION_CATEGORIES } from "@/lib/review-schema";
import { validateAnnotationDates, validateAnnotationGeometry } from "@/lib/validation";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";
import type { AnnotationCategory } from "@/lib/types";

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

  const geomCheck = validateAnnotationGeometry(body.geometry);
  if (!geomCheck.valid) {
    return NextResponse.json({ error: geomCheck.error }, { status: 400 });
  }
  const geometry = geomCheck.geometry;

  const validCats = new Set(ANNOTATION_CATEGORIES.map((c) => c.value));
  const category = String(body.category ?? "other") as AnnotationCategory;
  if (!validCats.has(category)) {
    return NextResponse.json({ error: "Invalid annotation category." }, { status: 400 });
  }

  const label = String(body.label ?? "").trim();
  if (!label) {
    return NextResponse.json({ error: "Annotation label is required." }, { status: 400 });
  }

  const imageDate = String(body.image_date ?? detail.defaults.after_date).trim();
  const evidenceAsOf = String(body.evidence_as_of ?? detail.defaults.as_of).trim();
  const dateCheck = validateAnnotationDates({ detail, imageDate, evidenceAsOf });
  if (!dateCheck.valid) {
    return NextResponse.json({ error: dateCheck.error }, { status: 400 });
  }

  const note = String(body.note ?? "").trim();
  const reviewerId = String(body.reviewer_id ?? "").trim() || "Reviewer-1";

  const { annotation, event } = createAnnotation(
    {
      case_id: id,
      image_date: imageDate,
      evidence_as_of: evidenceAsOf,
      geometry_type: geometry.type as "Polygon" | "Point",
      geometry,
      category,
      label,
      note,
      reviewer_id: reviewerId,
    },
    workspace
  );

  return NextResponse.json(
    {
      workspace,
      annotation,
      event,
      annotations: listAnnotationsForCase(id, workspace),
      events: listEventsForCase(id, workspace),
      workflow: getAllCaseStates(workspace)[id],
    },
    { status: 201 }
  );
}
