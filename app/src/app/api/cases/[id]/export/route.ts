import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getAllCaseStates, listAnnotationsForCase, listEventsForCase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const detail = loadCaseDetail(id);
  if (!detail) {
    return NextResponse.json({ error: `Case ${id} not found.` }, { status: 404 });
  }

  const events = listEventsForCase(id);
  const annotations = listAnnotationsForCase(id);
  const workflow = getAllCaseStates()[id] ?? {
    case_id: id,
    status: "pending",
    latest_decision: null,
    next_review_date: null,
    updated_at: null,
    event_count: 0,
    annotation_count: 0,
  };

  const payload = {
    schema: "twincheck.case_report/1",
    exported_at: new Date().toISOString(),
    audit_integrity: {
      storage_mode: "append_only_sqlite",
      tamper_evident_hash_chain: false,
      note: "Events are stored append-only with reserved prev_event_hash and event_hash fields. Cryptographic hash-chain verification is scheduled for Phase 5.",
    },
    case: {
      id: detail.id,
      location: {
        region: "Madre de Dios, Peru",
        lon: detail.lon,
        lat: detail.lat,
        protected_areas: detail.protected,
        elevation_m: detail.terrain.elev_m,
        slope_deg: detail.terrain.slope_deg,
        distance_to_water_m: detail.water_m,
        distance_to_road_m: detail.road_m,
      },
      alert_summary: {
        first_usable_outline_date: detail.first_date,
        raw_first_alert_date: detail.raw_first_date,
        last_alert_date: detail.last_date,
        total_alert_area_ha: detail.area_ha,
        forested_before_ha: detail.final.forest_ha,
        visible_loss_inside_outline_ha: detail.final.lost_ha,
        nearby_loss_within_100m_ha: detail.final.checks.nearby.lost_ha,
        engine_reading_as_of_2025_10_31: detail.final.reading,
        engine_confidence: detail.final.confidence,
        twins_matched: detail.twins.length,
        priority_rubric: detail.priority,
      },
      outlines_geojson_wgs84: detail.outlines,
      provenance: detail.provenance,
      retrospective_archive_comparison: detail.retrospective,
      legal_disclaimer:
        "Satellite imagery indicates suspected vegetation change only and cannot determine whether clearing was legally authorised.",
    },
    workflow_state: workflow,
    annotations,
    review_history: events,
    imagery_references: detail.observations.map((o) => ({
      date: o.date,
      known_at: o.known_at,
      mode: o.mode,
      scene_id: o.scene_id,
      clear_fraction: o.clear,
      alert_ndvi: o.alert_ndvi,
      twin_median_ndvi: o.twin_median_ndvi,
    })),
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="TwinCheck_${id}_report.json"`,
    },
  });
}
