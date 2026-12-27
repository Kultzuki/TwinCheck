export type EngineReading =
  | "loss_supported"
  | "possible_loss"
  | "no_loss_seen"
  | "shared_change"
  | "not_forest_before"
  | "not_enough_evidence";

export type WorkflowStatus = "pending" | "escalated" | "dismissed" | "hold" | "reopened";
export type DecisionAction = "escalate" | "dismiss" | "hold";

export type AnnotationCategory =
  | "suspected_clearing"
  | "cloud_obstruction"
  | "river_change"
  | "agricultural_field"
  | "existing_opening"
  | "needs_investigation"
  | "other";

export interface GeoJSONGeometry {
  type: "Polygon" | "MultiPolygon" | "Point" | "LineString" | "MultiLineString";
  coordinates: unknown;
}

export interface PriorityFactor {
  key: string;
  label: string;
  points: number;
}

export interface PriorityInfo {
  score: number;
  tier: "Urgent" | "High" | "Standard" | "Low";
  method: string;
  factors: PriorityFactor[];
}

export interface CaseSummary {
  id: string;
  story: string;
  role: "demo" | "backup";
  lon: number;
  lat: number;
  area_ha: number;
  forest_ha: number;
  lost_ha: number | null;
  nearby_lost_ha: number | null;
  first_date: string;
  raw_first_date: string;
  last_date: string;
  last_clear_date: string | null;
  reading: EngineReading;
  confidence: "normal" | "low";
  twins_count: number;
  radar_status: "supports_loss" | "no_change" | "not_enough";
  fire_status: "nearby" | "none_seen";
  river_status: "forest_before" | "part_forest" | "not_forest_before" | "unknown";
  protected: string[];
  withdrawn_frac: number;
  high_conf_frac: number;
  priority: PriorityInfo;
  thumb: string;
  bbox: [number, number, number, number];
  outline: GeoJSONGeometry | null;
}

export interface CasesManifest {
  generated_at: string;
  aoi: {
    name: string;
    bbox: [number, number, number, number];
    epsg: number;
    window: [string, string];
  };
  stories: Record<
    string,
    { title: string; required: boolean; cases: string[]; backups: string[] }
  >;
  case_count: number;
  cases: CaseSummary[];
  ranking_doc: {
    title: string;
    summary: string;
    factors: Array<{ factor: string; max_points: number; rule: string }>;
  };
}

export interface RadarTrackCheck {
  track: string;
  before: number;
  after: number;
  total_after?: number;
  last_date: string | null;
  last_known_at?: string | null;
  window_dates?: string[];
  window_known_at?: string[];
  change_db?: number;
  twin_change_db?: number;
  gap_db?: number;
  z?: number;
  twins?: number;
  usable?: boolean;
  supports_loss?: boolean;
  status?: "supports_loss" | "no_change" | "not_enough";
}

export interface EngineChecks {
  cloud: {
    status: "enough_views" | "one_view" | "no_view";
    clear_views: number;
    images: number;
    last_clear: string | null;
    alert_day_clear: number | null;
  };
  season: {
    status: "local_change" | "shared_change" | "no_change" | "not_enough";
    change: number | null;
    twin_change: number | null;
  };
  radar: {
    status: "supports_loss" | "no_change" | "not_enough";
    supporting_tracks?: string[];
    latest_supporting_date?: string | null;
    latest_usable_date?: string | null;
    tracks: RadarTrackCheck[];
  };
  river: {
    status: "forest_before" | "part_forest" | "not_forest_before" | "unknown";
    forest_share: number;
    past_water_share: number;
    water_m: number | null;
  };
  nearby: {
    status: "loss_beside_alert" | "none_seen" | "not_enough";
    lost_ha: number | null;
    within_m: number;
  };
  fire: {
    status: "nearby" | "none_seen";
    count: number;
    first?: string;
    last?: string;
    timing?: "after_loss" | "before_or_with_loss" | "unknown";
  };
}

export interface OpticalEngineRow {
  date: string;
  known_at: string;
  clear: number;
  twins: number;
  change?: number;
  twin_change?: number;
  gap?: number;
  z?: number;
  nbr_gap?: number;
  nbr_z?: number;
  lost_share?: number;
  lost_ha?: number;
  nearby_lost_ha?: number;
  twin_lost_share?: number;
}

export interface ObservationAsset {
  date: string;
  known_at: string;
  known_date: string;
  phase: "pre_alert" | "post_alert";
  scene_id: string;
  mode: "true_color_rgb" | "false_color_swir_nir_red";
  clear: number;
  cloud: number;
  shadow: number;
  usable: boolean;
  alert_ndvi: number | null;
  twin_median_ndvi: number | null;
  image: string;
  thumb: string;
  overlay: string | null;
}

export interface TwinItem {
  id: string;
  index: number;
  lon: number;
  lat: number;
  distance_m: number;
  sector: number;
  direction: string;
  mismatch: number;
  ndvi: number;
  nbr: number;
  season: number;
  treecover: number;
  elev: number;
  slope: number;
  latest_ndvi: number | null;
  latest_change: number | null;
  geometry: GeoJSONGeometry;
  pre_image: string;
  post_image: string;
  series: Record<string, number | null>;
}

export interface TimelineStep {
  as_of: string;
  reading: EngineReading;
  twins_used: number;
  twins_total?: number;
  confidence: "normal" | "low";
  outline_ha?: number;
  forest_ha: number;
  lost_ha: number | null;
  first_loss_seen: string | null;
  checks: EngineChecks;
  outline_date: string;
  optical?: OpticalEngineRow[];
  optical_count: number;
  last_optical: OpticalEngineRow | null;
  last_clear_optical?: OpticalEngineRow | null;
  last_judged_optical?: OpticalEngineRow | null;
  priority?: PriorityInfo;
}

export interface RadarSeriesTrack {
  track: string;
  points: Array<{
    date: string;
    known_at: string;
    known_date: string;
    alert_db: number | null;
    twin_median_db: number | null;
  }>;
}

export interface FirePoint {
  date: string;
  lon: number;
  lat: number;
  distance_m: number;
  within_check_radius: boolean;
}

export interface CaseDetail {
  id: string;
  story: string;
  role: "demo" | "backup";
  lon: number;
  lat: number;
  area_ha: number;
  first_date: string;
  raw_first_date: string;
  last_date: string;
  high_conf_frac: number;
  protected: string[];
  terrain: {
    elev_m: number;
    slope_deg: number;
  };
  water_m: number | null;
  road_m: number | null;
  treecover_2000_pct: number | null;
  prior_loss_share: number;
  season_prior_ndvi: number | null;
  retrospective: {
    withdrawn_frac: number;
    snapshot_as_seen: string;
    snapshot_current: string;
    curation_note: string | null;
    disclaimer: string;
  };
  priority: PriorityInfo;
  defaults: {
    before_date: string;
    after_date: string;
    as_of: string;
  };
  bounds: {
    chip_coordinates: [[number, number], [number, number], [number, number], [number, number]];
    chip_bbox: [number, number, number, number];
    wide_coordinates: [[number, number], [number, number], [number, number], [number, number]];
    wide_bbox: [number, number, number, number];
    wide_pre_image: string;
    wide_post_image: string;
    wide_post_date: string;
  };
  outlines: Record<
    string,
    {
      date: string;
      area_ha: number;
      geometry: GeoJSONGeometry;
      interior_point?: [number, number] | null;
      nearby_band_geometry?: GeoJSONGeometry | null;
    }
  >;
  nearby_band_geometry: GeoJSONGeometry | null;
  alert_baseline: {
    ndvi: number;
    nbr: number;
    season: number;
    treecover: number;
    elev: number;
    slope: number;
  } | null;
  alert_crops: { pre: string; post: string } | null;
  twins: TwinItem[];
  observations: ObservationAsset[];
  radar_series: RadarSeriesTrack[];
  fire_points: FirePoint[];
  final: {
    as_of: string;
    reading: EngineReading;
    twins_used: number;
    confidence: "normal" | "low";
    forest_ha: number;
    lost_ha: number | null;
    first_loss_seen: string | null;
    checks: EngineChecks;
    optical: OpticalEngineRow[];
  };
  timeline: TimelineStep[];
  provenance: {
    crs_source: string;
    crs_display: string;
    crs_vectors: string;
    alert_source: string;
    optical_source: string;
    radar_source: string;
    cloud_mask: string;
    context_sources: string;
    publication_note: string;
  };
}

export interface ReviewAnnotation {
  id: string;
  case_id: string;
  image_date: string;
  evidence_as_of: string;
  geometry_type: "Polygon" | "Point";
  geometry: GeoJSONGeometry;
  category: AnnotationCategory;
  label: string;
  note: string;
  reviewer_id: string;
  created_at: string;
  archived: boolean;
}

export interface WatchdogRule {
  reason_code: string;
  expected_outcome: string;
  check_after_date: string | null;
  baseline_reading: EngineReading;
  baseline_as_of: string;
  reopen_trigger_hint: string;
  rule_version?: string;
}

export type WatchdogOutcome =
  | "no_new_observations"
  | "no_new_usable_evidence"
  | "expectation_consistent"
  | "more_evidence_required"
  | "limited_evidence_manual_review"
  | "new_evidence_for_review"
  | "expectation_contradicted"
  | "case_reopened";

export type WatchdogMonitoringState =
  | "not_monitored"
  | "awaiting_imagery"
  | "monitoring"
  | "check_due"
  | "expectation_supported"
  | "more_evidence_required"
  | "ready_for_review"
  | "reopened";

export interface WatchdogEvidenceItem {
  kind: "optical" | "radar";
  date: string;
  known_date: string;
  usable: boolean;
  excluded_reason?: string;
  clear?: number;
  twins?: number;
  gap?: number | null;
  z?: number | null;
  lost_ha?: number | null;
  nearby_lost_ha?: number | null;
  track?: string;
  gap_db?: number | null;
  supports_loss?: boolean;
  radar_status?: "supports_loss" | "no_change" | "not_enough";
}

export interface WatchdogEvaluationPayload {
  rule_version: string;
  evaluated_decision_uuid: string;
  evaluated_decision_action: "dismiss" | "hold";
  evaluated_reason_code: string;
  evaluated_reason_label: string;
  original_reviewer_id: string;
  original_note: string;
  original_expected_outcome: string;
  baseline_as_of: string;
  baseline_reading: EngineReading;
  check_after_date: string | null;
  evaluation_as_of: string;
  outcome: WatchdogOutcome;
  monitoring_state: WatchdogMonitoringState;
  should_reopen: boolean;
  needs_another_check: boolean;
  early_reconsideration: boolean;
  scheduled_check_due: boolean;
  evidence_fingerprint: string;
  new_usable_optical_dates: string[];
  new_cloudy_optical_dates: string[];
  new_radar_dates: string[];
  excluded_observations: Array<{ date: string; kind: "optical" | "radar"; reason: string }>;
  triggering_evidence: WatchdogEvidenceItem[];
  triggering_date: string | null;
  current_reading: EngineReading;
  current_lost_ha: number | null;
  current_nearby_lost_ha: number | null;
  current_twins_used: number;
  plain_headline: string;
  plain_summary: string;
  what_expected: string;
  what_changed: string;
  why_outcome: string;
  scientific_explanation: string;
  limitations_note: string | null;
}

export interface ReviewEvent {
  id: number;
  event_uuid: string;
  case_id: string;
  event_type:
    | "decision_escalate"
    | "decision_dismiss"
    | "decision_hold"
    | "annotation_created"
    | "watchdog_checked"
    | "watchdog_no_usable_evidence"
    | "watchdog_evidence_updated"
    | "case_reopened";
  reviewer_id: string;
  created_at: string;
  evidence_as_of: string;
  decision_action: DecisionAction | null;
  reason_code: string | null;
  reason_label: string | null;
  note: string;
  evidence_refs: string[];
  annotation_ids: string[];
  expected_outcome: string | null;
  watchdog_rule: WatchdogRule | null;
  watchdog_payload?: WatchdogEvaluationPayload | null;
  next_review_date: string | null;
  prev_event_hash: string | null;
  event_hash: string | null;
}

export interface CaseWorkflowState {
  case_id: string;
  status: WorkflowStatus;
  latest_decision: ReviewEvent | null;
  latest_watchdog_event: ReviewEvent | null;
  reopen_event: ReviewEvent | null;
  monitoring_state: WatchdogMonitoringState;
  next_review_date: string | null;
  updated_at: string | null;
  event_count: number;
  annotation_count: number;
}
