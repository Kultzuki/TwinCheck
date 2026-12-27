import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import {
  getCaseState,
  getLegacyMigrationInfo,
  listAnnotationsForCase,
  listEventsForCase,
} from "@/lib/db";
import { AUDIT_CHAIN_VERSION, verifyEventChain } from "@/lib/audit-chain";
import { WATCHDOG_RULE_VERSION } from "@/lib/watchdog";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(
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

  const events = listEventsForCase(id, workspace);
  const annotations = listAnnotationsForCase(id, workspace);
  const workflow = getCaseState(id, workspace);
  const verification = verifyEventChain(events, { expectedCaseId: id, annotations });
  const legacyMigration = getLegacyMigrationInfo(workspace);

  const watchdogEvents = events.filter(
    (e) =>
      e.event_type === "watchdog_checked" ||
      e.event_type === "watchdog_no_usable_evidence" ||
      e.event_type === "watchdog_evidence_updated" ||
      e.event_type === "case_reopened"
  );

  const payload = {
    schema: "twincheck.case_report/2",
    workspace,
    demonstration_workspace: workspace === "demo",
    exported_at: new Date().toISOString(),
    audit_integrity: {
      storage_mode: "append_only_sqlite_sha256_chain",
      tamper_evident_hash_chain: true,
      chain_version: AUDIT_CHAIN_VERSION,
      hash_algorithm: "SHA-256",
      event_count: events.length,
      final_chain_hash: verification.final_chain_hash,
      verification_scope: verification.verification_scope,
      what_this_proves: verification.what_this_proves,
      what_this_cannot_prove: verification.what_this_cannot_prove,
      legacy_migration: legacyMigration,
      verification_instructions:
        "Upload this JSON file to TwinCheck's Review History verification tool (or POST to /api/audit/verify) to independently recompute every SHA-256 event hash. To detect complete local rewriting or deletion of trailing events, save the final_chain_hash and event_count separately when exporting and compare them during verification.",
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
      scientific_limitations: [
        "Archived historical replay uses Madre de Dios Aug–Oct 2025 imagery, not a live satellite feed.",
        "Satellite imagery cannot determine legal authorisation or property/parcel boundaries.",
        "Cloud cover and small forest footprints (<0.20 ha) can leave alerts inconclusive.",
        "Provider alert withdrawal does not establish whether forest loss occurred.",
      ],
    },
    workflow_state: workflow,
    watchdog_summary: {
      rule_version: WATCHDOG_RULE_VERSION,
      monitoring_state: workflow.monitoring_state,
      active_rule: workflow.latest_decision?.watchdog_rule ?? null,
      checks_recorded: watchdogEvents.length,
      reopened: workflow.status === "reopened",
      reopen_event: workflow.reopen_event,
      latest_watchdog_event: workflow.latest_watchdog_event,
    },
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

  const filename =
    workspace === "demo"
      ? `TwinCheck_DEMO_${id}_report.json`
      : `TwinCheck_${id}_report.json`;

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
