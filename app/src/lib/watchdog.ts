import type {
  CaseDetail,
  EngineReading,
  ObservationAsset,
  RadarTrackCheck,
  ReviewEvent,
  TimelineStep,
  WatchdogEvaluationPayload,
  WatchdogEvidenceItem,
  WatchdogMonitoringState,
  WatchdogOutcome,
  WatchdogRule,
} from "./types";
import { formatHumanDate, PLAIN_READING } from "./plain-language";

/**
 * Versioned rule identifier stored with every Watchdog evaluation so historical
 * evaluations remain interpretable if thresholds or rules evolve in the future.
 */
export const WATCHDOG_RULE_VERSION = "watchdog-rules/1.0";

/** Scientific thresholds reused directly from pipeline/config.json (never invented here). */
const MIN_CLEAR_FRACTION = 0.7;
const MIN_MATCHED_TWINS = 5;
/** Area comparisons use integer hundredths of a hectare (0.01 ha units) to avoid binary float drift. */
const NEARBY_LOSS_HUNDREDTHS = 20; // 0.20 ha
const AREA_GROWTH_HUNDREDTHS = 20; // 0.20 ha

function toHundredthsHa(ha: number): number {
  return Math.round(ha * 100);
}

function trackSupportsLoss(tr: RadarTrackCheck): boolean {
  if (typeof tr.supports_loss === "boolean") return tr.supports_loss;
  return (
    typeof tr.gap_db === "number" &&
    tr.gap_db <= -1.2 &&
    typeof tr.z === "number" &&
    tr.z <= -3
  );
}

function getTrackStatus(tr: RadarTrackCheck): "supports_loss" | "no_change" | "not_enough" {
  if (tr.status) return tr.status;
  if (trackSupportsLoss(tr)) return "supports_loss";
  if (typeof tr.gap_db === "number") return "no_change";
  return "not_enough";
}

export interface WatchdogRuleSpec {
  reason_code: string;
  action: "dismiss" | "hold";
  title: string;
  expected_observation: string;
  relevant_evidence: string;
  quality_requirements: string;
  supports_original: string;
  contradicts_original: string;
  requires_another_check: string;
  requires_reopen: string;
  limitations: string;
  support_level: "full" | "partial" | "conservative_fallback";
}

export const WATCHDOG_RULE_MATRIX: WatchdogRuleSpec[] = [
  {
    reason_code: "cloud_or_shadow",
    action: "dismiss",
    title: "Cloud or cloud shadow",
    expected_observation: "Subsequent clear satellite passes continue to show intact forest canopy.",
    relevant_evidence: "Post-baseline clear Sentinel-2 passes (>=70% clear, >=5 twins) and same-track OPERA radar.",
    quality_requirements: "Cloudy/shadowed views (<70% clear) are excluded and can never trigger reopening.",
    supports_original: "New clear views confirm no forest loss or shared seasonal change.",
    contradicts_original: "New usable observations reach sustained local loss (loss_supported).",
    requires_another_check: "Only one clear pass shows possible loss or fewer than 5 twins are available.",
    requires_reopen: "Sustained forest loss supported by new usable observations after dismissal.",
    limitations: "Persistent cloud cover can delay confirmation until two clear passes arrive.",
    support_level: "full",
  },
  {
    reason_code: "seasonal_change",
    action: "dismiss",
    title: "Seasonal vegetation change",
    expected_observation: "Alert area continues tracking the seasonal behaviour of its matched spatial twins.",
    relevant_evidence: "Post-baseline optical greenness gap relative to >=5 matched undisturbed twins.",
    quality_requirements: "Requires >=70% clear optical view and >=5 matched spatial twins.",
    supports_original: "New clear views remain shared_change or no_loss_seen relative to twins.",
    contradicts_original: "Alert area exhibits sustained localized decline (loss_supported + local_change) while twins stay stable.",
    requires_another_check: "Single possible_loss pass or fewer than 5 matched twins.",
    requires_reopen: "Localized loss supported against >=5 matched twins after dismissal.",
    limitations: "Extreme localized drought on a single soil type could still differ from surrounding twins.",
    support_level: "full",
  },
  {
    reason_code: "river_or_sandbar",
    action: "dismiss",
    title: "River or sandbar movement",
    expected_observation: "Observed change remains confined to river channel or exposed sediment with no new forest clearing.",
    relevant_evidence: "Prior-forest status, post-baseline sustained loss in forested pixels, and 100 m nearby-band loss.",
    quality_requirements: "Requires usable clear optical passes (>=70% clear, >=5 twins).",
    supports_original: "Site remains not_forest_before or no_loss_seen with no new adjacent forest clearing.",
    contradicts_original: "Sustained loss supported on forested pixels, or new adjacent clearing (>=0.20 ha) appearing after baseline.",
    requires_another_check: "Single unclear or partially forested observation.",
    requires_reopen: "Sustained loss in previously forested land or new adjacent forest loss beyond baseline.",
    limitations: "Satellite imagery cannot distinguish natural riverbank erosion from human clearing along active meanders.",
    support_level: "partial",
  },
  {
    reason_code: "previously_nonforest",
    action: "dismiss",
    title: "Previously nonforest / existing opening",
    expected_observation: "Area was already open beforehand and no new clearing expands into surrounding intact forest.",
    relevant_evidence: "Prior-forest status, post-baseline loss inside forested outline portion, and 100 m nearby-band loss.",
    quality_requirements: "Requires usable clear optical passes (>=70% clear, >=5 twins).",
    supports_original: "Area remains not_forest_before or no_loss_seen with no new adjacent expansion.",
    contradicts_original: "Sustained loss supported in forested pixels or new clearing (>=0.20 ha) expanding into nearby forest.",
    requires_another_check: "Single observation suggesting possible change near the boundary.",
    requires_reopen: "Sustained loss in previously forested pixels or measurable expansion into nearby forest.",
    limitations: "Expansion is only measured inside the alert outline and 100 m surrounding band; wider expansion is not tracked.",
    support_level: "partial",
  },
  {
    reason_code: "agricultural_activity",
    action: "dismiss",
    title: "Agricultural activity / crop cycle",
    expected_observation: "Vegetation changes remain confined to previously cultivated parcels.",
    relevant_evidence: "Prior-forest canopy baseline, sustained loss readings, and 100 m adjacent forest loss.",
    quality_requirements: "Requires usable clear optical passes (>=70% clear, >=5 twins).",
    supports_original: "Subsequent clear passes show no_loss_seen or shared_change without adjacent forest expansion.",
    contradicts_original: "Sustained loss inside previously established forest or new clearing (>=0.20 ha) expanding into adjacent forest.",
    requires_another_check: "Possible loss on partially forested ground where parcel boundaries are unknown (manual review).",
    requires_reopen: "Sustained loss on previously intact forest or measurable expansion into adjacent forest beyond baseline.",
    limitations: "TwinCheck does not contain legal parcel or farm boundaries; agricultural vs. forest-edge expansion requires human verification.",
    support_level: "partial",
  },
  {
    reason_code: "sensor_disagreement",
    action: "dismiss",
    title: "Sensor artifact / radar disagreement",
    expected_observation: "Further reliable optical observations continue to show intact forest canopy.",
    relevant_evidence: "Post-baseline clear optical passes (>=70% clear, >=5 twins) and same-track radar convergence.",
    quality_requirements: "Radar alone on steep terrain never overrides clear optical views showing intact forest.",
    supports_original: "New clear optical passes show no_loss_seen or shared_change.",
    contradicts_original: "New clear optical observations confirm sustained loss (loss_supported) or optical + radar converge on loss.",
    requires_another_check: "Only radar changed without clear optical confirmation, or only one clear optical pass saw possible loss.",
    requires_reopen: "Optical evidence confirms sustained loss or resolves disagreement in favour of forest loss.",
    limitations: "Radar cannot always detect small or selective clearings and is sensitive to steep slopes.",
    support_level: "full",
  },
  {
    reason_code: "no_persistent_loss",
    action: "dismiss",
    title: "No persistent loss observed",
    expected_observation: "Future clear observations remain consistent with the pre-alert forest baseline.",
    relevant_evidence: "Post-baseline clear optical passes (>=70% clear, >=5 twins) and same-track radar.",
    quality_requirements: "Requires usable clear optical passes (>=70% clear, >=5 twins).",
    supports_original: "New clear passes continue to show no_loss_seen or shared_change.",
    contradicts_original: "Subsequent usable evidence supports sustained forest loss (loss_supported).",
    requires_another_check: "A single clear pass shows possible_loss.",
    requires_reopen: "Sustained forest loss supported by subsequent clear observations.",
    limitations: "Short-lived canopy disturbances smaller than 0.20 ha may remain below detection thresholds.",
    support_level: "full",
  },
  {
    reason_code: "other_dismiss",
    action: "dismiss",
    title: "Other documented reason",
    expected_observation: "No sustained forest loss appears in subsequent usable satellite observations.",
    relevant_evidence: "Structured optical and radar readings from the evidence engine.",
    quality_requirements: "Conservative fallback; does not parse arbitrary free-text expectations.",
    supports_original: "New clear views show no_loss_seen, shared_change, or not_forest_before.",
    contradicts_original: "New usable observations reach sustained loss (loss_supported).",
    requires_another_check: "Possible loss or insufficient evidence.",
    requires_reopen: "Sustained forest loss supported by new usable observations.",
    limitations: "Free-text dismissal expectations cannot be automatically verified; only structured satellite readings are checked.",
    support_level: "conservative_fallback",
  },
  {
    reason_code: "insufficient_imagery",
    action: "hold",
    title: "Insufficient clear imagery (cloud cover)",
    expected_observation: "Re-evaluate once clear optical passes or informative multi-view evidence arrive.",
    relevant_evidence: "New usable clear optical views (>=70% clear, >=5 twins) after baseline.",
    quality_requirements: "Cloudy passes (<70% clear) are skipped and never wake up the hold.",
    supports_original: "No new clear imagery yet; case remains on hold.",
    contradicts_original: "N/A (hold returns when informative imagery arrives, even if loss is not yet confirmed).",
    requires_another_check: "Only one clear view arrived and evidence is still preliminary.",
    requires_reopen: "Sufficient clear views arrive (enough_views) or a decisive reading (loss_supported, no_loss_seen, shared_change, not_forest_before) is reached.",
    limitations: "Persistent cloud cover can keep a held alert waiting until clear passes are acquired.",
    support_level: "full",
  },
  {
    reason_code: "single_observation_only",
    action: "hold",
    title: "Single observation — awaiting confirmation",
    expected_observation: "Confirm whether the initial change persists on a subsequent clear pass.",
    relevant_evidence: "Additional clear optical passes or new same-track radar confirmation after baseline.",
    quality_requirements: "Requires at least one new usable post-baseline observation.",
    supports_original: "No new usable confirmation pass has arrived yet.",
    contradicts_original: "N/A (returns for human review once follow-up pass clarifies persistence).",
    requires_another_check: "Subsequent passes were cloudy or had fewer than 5 matched twins.",
    requires_reopen: "A new usable optical pass provides multi-view context (enough_views) or radar/optical reaches a decisive reading.",
    limitations: "Single-pass anomalies followed by cloud cover remain waiting until a clear follow-up arrives.",
    support_level: "full",
  },
  {
    reason_code: "insufficient_twins",
    action: "hold",
    title: "Too few matched spatial twins / low confidence",
    expected_observation: "Re-assess once a usable observation achieves >=5 matched spatial twins or decisive evidence.",
    relevant_evidence: "Matched twin count (>=5) and reading transitions on post-baseline usable passes.",
    quality_requirements: "Cannot wake up if usable observations still lack matched twins and remain inconclusive.",
    supports_original: "Subsequent passes still lack sufficient twins or forested footprint.",
    contradicts_original: "N/A (returns when matched twin quality improves or a decisive reading is reached).",
    requires_another_check: "New imagery arrived but still has <5 twins and inconclusive reading.",
    requires_reopen: "A new usable pass achieves >=5 matched twins with informative evidence, or a decisive reading is reached.",
    limitations: "Cases with very small pre-alert forest footprint (e.g., <0.20 ha) may permanently remain insufficient.",
    support_level: "full",
  },
  {
    reason_code: "sensor_disagreement_hold",
    action: "hold",
    title: "Optical and radar signals disagree",
    expected_observation: "Resolve discrepancy with subsequent clear optical and same-track radar observations.",
    relevant_evidence: "New post-baseline optical passes and same-track radar status.",
    quality_requirements: "Requires new usable optical or radar pass after baseline.",
    supports_original: "Sensors remain inconclusive or no new usable pass arrived.",
    contradicts_original: "N/A (returns when sensors converge or clear optical evidence becomes decisive).",
    requires_another_check: "Only cloudy imagery or unchanged radar available.",
    requires_reopen: "Optical and radar converge, or new clear optical passes reach a decisive reading (loss_supported, no_loss_seen, shared_change).",
    limitations: "Small clearings may remain visible optically while radar shows no change.",
    support_level: "full",
  },
  {
    reason_code: "cause_unclear_hold",
    action: "hold",
    title: "Change visible, cause unclear",
    expected_observation: "Monitor subsequent clear passes to see whether the affected area expands or resolves.",
    relevant_evidence: "Post-baseline clear optical passes, lost_ha inside outline, and nearby_lost_ha.",
    quality_requirements: "Requires usable clear optical passes (>=70% clear, >=5 twins).",
    supports_original: "Affected area remains stable without measurable expansion.",
    contradicts_original: "Affected area expands (>=0.20 ha growth inside or nearby) or reading escalates to loss_supported.",
    requires_another_check: "No new clear pass yet, or area unchanged while reading stays preliminary.",
    requires_reopen: "Measurable expansion (>=0.20 ha) or escalation to loss_supported on new usable imagery.",
    limitations: "Optical imagery alone often cannot identify the cause of narrow linear openings.",
    support_level: "partial",
  },
];

export function getRuleSpec(reasonCode: string): WatchdogRuleSpec | undefined {
  return WATCHDOG_RULE_MATRIX.find((r) => r.reason_code === reasonCode);
}

export interface WatchdogEvaluateInput {
  caseData: CaseDetail;
  decisionEvent: ReviewEvent;
  watchdogRule: WatchdogRule;
  evaluationAsOf: string;
  previousWatchdogEvents?: ReviewEvent[];
}

function getStepAtOrBefore(timeline: TimelineStep[], isoDate: string): TimelineStep | null {
  for (let i = timeline.length - 1; i >= 0; i--) {
    if (timeline[i]!.as_of <= isoDate) return timeline[i]!;
  }
  return timeline[0] ?? null;
}

interface TrackSignature {
  after: number;
  total_after: number;
  last_date: string | null;
  last_known_at: string | null;
  window_sig: string;
}

function getRadarTrackSignatureMap(tracks: RadarTrackCheck[]): Map<string, TrackSignature> {
  const map = new Map<string, TrackSignature>();
  for (const t of tracks) {
    const winSig = `${(t.window_dates ?? []).join(",")}|${(t.window_known_at ?? []).join(",")}`;
    map.set(t.track, {
      after: t.after,
      total_after: t.total_after ?? t.after,
      last_date: t.last_date,
      last_known_at: t.last_known_at ?? null,
      window_sig: winSig,
    });
  }
  return map;
}

/**
 * Pure, deterministic Watchdog evaluation engine.
 * Never mutates state, never reads the database, never uses system clock for evidence availability,
 * and never accesses retrospective 2026 withdrawal fields.
 */
export function evaluateWatchdog(input: WatchdogEvaluateInput): WatchdogEvaluationPayload {
  const { caseData, decisionEvent, watchdogRule, evaluationAsOf } = input;
  const action: "dismiss" | "hold" =
    decisionEvent.decision_action === "hold" ? "hold" : "dismiss";
  const reasonCode = watchdogRule.reason_code || decisionEvent.reason_code || (action === "hold" ? "insufficient_imagery" : "other_dismiss");
  const reasonLabel =
    decisionEvent.reason_label ||
    getRuleSpec(reasonCode)?.title ||
    reasonCode;
  const baselineAsOf = watchdogRule.baseline_as_of || decisionEvent.evidence_as_of;
  const checkAfterDate = watchdogRule.check_after_date ?? decisionEvent.next_review_date ?? null;
  const scheduledCheckDue = Boolean(checkAfterDate && evaluationAsOf >= checkAfterDate);

  const baselineStep = getStepAtOrBefore(caseData.timeline, baselineAsOf);
  const currentStep = getStepAtOrBefore(caseData.timeline, evaluationAsOf);

  const baselineReading: EngineReading =
    watchdogRule.baseline_reading || baselineStep?.reading || "not_enough_evidence";
  const currentReading: EngineReading = currentStep?.reading ?? baselineReading;
  const currentLostHa = currentStep?.lost_ha ?? null;
  const currentNearbyLostHa = currentStep?.checks.nearby.lost_ha ?? null;
  const currentTwinsUsed = currentStep?.twins_used ?? 0;

  const baselineLostHaNullable = baselineStep?.lost_ha ?? null;
  const baselineNearbyLostHaNullable = baselineStep?.checks.nearby.lost_ha ?? null;
  const baselineClearViews = baselineStep?.checks.cloud.clear_views ?? 0;
  const currentClearViews = currentStep?.checks.cloud.clear_views ?? 0;

  const spec = getRuleSpec(reasonCode);

  // Strict dated optical rows: prefer currentStep.optical (computed against the exact dated outline & twins)
  // so early growing outlines never inherit measurements from a later outline.
  // An observation is newly available after baselineAsOf if its acquisition OR publication date is > baselineAsOf
  // (handling passes acquired on baselineAsOf that were not published until the next day).
  const baselineOpticalDates = new Set(
    (baselineStep?.optical ?? [])
      .filter((r) => r.known_at.slice(0, 10) <= baselineAsOf)
      .map((r) => r.date)
  );
  const datedOpticalRows = currentStep?.optical
    ? currentStep.optical.filter((r) => {
        const knownDate = r.known_at.slice(0, 10);
        const newlyAvailable =
          knownDate > baselineAsOf || (r.date > baselineAsOf && !baselineOpticalDates.has(r.date));
        return newlyAvailable && r.date <= evaluationAsOf && knownDate <= evaluationAsOf;
      })
    : null;

  const postBaselineObs: ObservationAsset[] = caseData.observations.filter(
    (o) =>
      (o.known_date > baselineAsOf || o.date > baselineAsOf) &&
      o.date <= evaluationAsOf &&
      o.known_date <= evaluationAsOf
  );

  const newUsableOpticalDates: string[] = [];
  const newCloudyOpticalDates: string[] = [];
  const excludedObservations: Array<{ date: string; kind: "optical" | "radar"; reason: string }> = [];
  const eligibleEvidenceItems: WatchdogEvidenceItem[] = [];

  if (datedOpticalRows !== null) {
    for (const row of datedOpticalRows) {
      const clearFrac = row.clear;
      const twinsCount = row.twins;
      if (clearFrac < MIN_CLEAR_FRACTION) {
        newCloudyOpticalDates.push(row.date);
        excludedObservations.push({
          date: row.date,
          kind: "optical",
          reason: `Cloudy or obscured view (${Math.round(clearFrac * 100)}% clear; requires at least 70% clear).`,
        });
        continue;
      }
      if (twinsCount < MIN_MATCHED_TWINS || typeof row.gap !== "number") {
        excludedObservations.push({
          date: row.date,
          kind: "optical",
          reason: `Clear view (${Math.round(clearFrac * 100)}% clear) but only ${twinsCount} matched nearby forests were clear (requires at least ${MIN_MATCHED_TWINS}).`,
        });
        continue;
      }
      newUsableOpticalDates.push(row.date);
      eligibleEvidenceItems.push({
        kind: "optical",
        date: row.date,
        known_date: row.known_at.slice(0, 10),
        usable: true,
        clear: clearFrac,
        twins: twinsCount,
        gap: row.gap ?? null,
        z: row.z ?? null,
        lost_ha: row.lost_ha ?? null,
        nearby_lost_ha: row.nearby_lost_ha ?? null,
      });
    }
  } else {
    // Fallback for legacy case bundles lacking step.optical
    const eligibleSteps = caseData.timeline.filter(
      (s) => s.as_of > baselineAsOf && s.as_of <= evaluationAsOf
    );
    const opticalRowByDate = new Map<string, NonNullable<TimelineStep["last_optical"]>>();
    for (const s of eligibleSteps) {
      if (s.last_optical && s.last_optical.date > baselineAsOf && s.last_optical.date <= evaluationAsOf) {
        opticalRowByDate.set(s.last_optical.date, s.last_optical);
      }
    }
    for (const obs of postBaselineObs) {
      const engineRow = opticalRowByDate.get(obs.date);
      const clearFrac = engineRow ? engineRow.clear : obs.clear;
      const twinsCount = engineRow ? engineRow.twins : 0;

      if (!obs.usable || clearFrac < MIN_CLEAR_FRACTION) {
        newCloudyOpticalDates.push(obs.date);
        excludedObservations.push({
          date: obs.date,
          kind: "optical",
          reason: `Cloudy or obscured view (${Math.round(clearFrac * 100)}% clear; requires at least 70% clear).`,
        });
        continue;
      }

      if (engineRow && (engineRow.twins < MIN_MATCHED_TWINS || engineRow.gap === undefined)) {
        excludedObservations.push({
          date: obs.date,
          kind: "optical",
          reason: `Clear view (${Math.round(clearFrac * 100)}% clear) but only ${engineRow.twins} matched nearby forests were clear (requires at least ${MIN_MATCHED_TWINS}).`,
        });
        continue;
      }

      newUsableOpticalDates.push(obs.date);
      eligibleEvidenceItems.push({
        kind: "optical",
        date: obs.date,
        known_date: obs.known_date,
        usable: true,
        clear: clearFrac,
        twins: twinsCount,
        gap: engineRow?.gap ?? null,
        z: engineRow?.z ?? null,
        lost_ha: engineRow?.lost_ha ?? null,
        nearby_lost_ha: engineRow?.nearby_lost_ha ?? null,
      });
    }
  }

  // Inspect radar: detect genuinely new post-baseline passes even beyond the 3-pass rolling window
  const baselineTracks = getRadarTrackSignatureMap(baselineStep?.checks.radar.tracks ?? []);
  const currentTracks = currentStep?.checks.radar.tracks ?? [];
  const newRadarDatesSet = new Set<string>();

  for (const tr of currentTracks) {
    const prev = baselineTracks.get(tr.track);
    const curTotal = tr.total_after ?? tr.after;
    const prevTotal = prev?.total_after ?? 0;
    const curWinSig = `${(tr.window_dates ?? []).join(",")}|${(tr.window_known_at ?? []).join(",")}`;
    const prevWinSig = prev?.window_sig ?? "";

    // Resolve known_date via track metadata or radar_series before deciding availability
    const seriesTrack = caseData.radar_series.find((rs) => rs.track === tr.track);
    const matchingPt = tr.last_date
      ? seriesTrack?.points.find((p) => p.date === tr.last_date)
      : undefined;
    const knownDate =
      tr.last_known_at?.slice(0, 10) ?? matchingPt?.known_date ?? evaluationAsOf;

    const isAfterBaseline =
      Boolean(tr.last_date) &&
      tr.last_date! <= evaluationAsOf &&
      (tr.last_date! > baselineAsOf || knownDate > baselineAsOf);

    const hasNewPass =
      isAfterBaseline &&
      (curTotal > prevTotal ||
        tr.last_date !== (prev?.last_date ?? null) ||
        (curWinSig !== "|" && curWinSig !== prevWinSig));

    if (hasNewPass && tr.last_date) {
      if (knownDate > evaluationAsOf) {
        excludedObservations.push({
          date: tr.last_date,
          kind: "radar",
          reason: `Radar pass acquired ${tr.last_date} was not produced until ${knownDate}.`,
        });
        continue;
      }

      if (tr.gap_db === undefined || tr.gap_db === null) {
        excludedObservations.push({
          date: tr.last_date,
          kind: "radar",
          reason: `Radar track ${tr.track} pass on ${tr.last_date} did not have enough valid post-alert passes for comparison yet.`,
        });
        continue;
      }

      const tSupportsLoss = trackSupportsLoss(tr);
      const tStatus = getTrackStatus(tr);

      newRadarDatesSet.add(tr.last_date);
      eligibleEvidenceItems.push({
        kind: "radar",
        date: tr.last_date,
        known_date: knownDate,
        usable: true,
        track: tr.track,
        gap_db: tr.gap_db ?? null,
        z: tr.z ?? null,
        twins: tr.twins,
        supports_loss: tSupportsLoss,
        radar_status: tStatus,
      });
    }
  }

  const newRadarDates = [...newRadarDatesSet].sort();
  const hasNewUsableOptical = newUsableOpticalDates.length > 0;
  const hasNewUsableRadar = newRadarDates.length > 0;
  const hasAnyNewUsableEvidence = hasNewUsableOptical || hasNewUsableRadar;
  const hasAnyPostBaselineActivity =
    (datedOpticalRows ? datedOpticalRows.length > 0 : postBaselineObs.length > 0) ||
    newRadarDates.length > 0 ||
    excludedObservations.length > 0;

  // Deterministic fingerprint for idempotency / duplicate-reopen prevention
  const evidenceFingerprint = [
    decisionEvent.event_uuid,
    WATCHDOG_RULE_VERSION,
    baselineAsOf,
    newUsableOpticalDates.join(","),
    newRadarDates.join(","),
    currentReading,
    currentLostHa !== null ? currentLostHa.toFixed(2) : "null",
    currentNearbyLostHa !== null ? currentNearbyLostHa.toFixed(2) : "null",
  ].join("|");

  // Helper to build final payload
  const buildResult = (params: {
    outcome: WatchdogOutcome;
    monitoring_state: WatchdogMonitoringState;
    should_reopen: boolean;
    needs_another_check: boolean;
    plain_headline: string;
    plain_summary: string;
    what_changed: string;
    why_outcome: string;
    scientific_explanation: string;
    limitations_note?: string | null;
    triggering_evidence?: WatchdogEvidenceItem[];
  }): WatchdogEvaluationPayload => {
    const trig = params.triggering_evidence ?? [];
    const trigDate =
      trig.length > 0
        ? [...trig].map((t) => t.date).sort().pop() ?? null
        : newUsableOpticalDates[newUsableOpticalDates.length - 1] ??
          newRadarDates[newRadarDates.length - 1] ??
          null;
    const earlyReconsideration =
      params.should_reopen && Boolean(checkAfterDate && evaluationAsOf < checkAfterDate);

    return {
      rule_version: WATCHDOG_RULE_VERSION,
      evaluated_decision_uuid: decisionEvent.event_uuid,
      evaluated_decision_action: action,
      evaluated_reason_code: reasonCode,
      evaluated_reason_label: reasonLabel,
      original_reviewer_id: decisionEvent.reviewer_id,
      original_note: decisionEvent.note,
      original_expected_outcome: watchdogRule.expected_outcome,
      baseline_as_of: baselineAsOf,
      baseline_reading: baselineReading,
      check_after_date: checkAfterDate,
      evaluation_as_of: evaluationAsOf,
      outcome: params.outcome,
      monitoring_state: params.monitoring_state,
      should_reopen: params.should_reopen,
      needs_another_check: params.needs_another_check,
      early_reconsideration: earlyReconsideration,
      scheduled_check_due: scheduledCheckDue,
      evidence_fingerprint: evidenceFingerprint,
      new_usable_optical_dates: newUsableOpticalDates,
      new_cloudy_optical_dates: newCloudyOpticalDates,
      new_radar_dates: newRadarDates,
      excluded_observations: excludedObservations,
      triggering_evidence: trig,
      triggering_date: trigDate,
      current_reading: currentReading,
      current_lost_ha: currentLostHa,
      current_nearby_lost_ha: currentNearbyLostHa,
      current_twins_used: currentTwinsUsed,
      plain_headline: params.plain_headline,
      plain_summary: params.plain_summary,
      what_expected: watchdogRule.expected_outcome,
      what_changed: params.what_changed,
      why_outcome: params.why_outcome,
      scientific_explanation: params.scientific_explanation,
      limitations_note: params.limitations_note ?? spec?.limitations ?? null,
    };
  };

  // Gate 1: Evaluation date is not after baseline -> no new observations
  if (evaluationAsOf <= baselineAsOf || (!hasAnyNewUsableEvidence && !hasAnyPostBaselineActivity)) {
    return buildResult({
      outcome: "no_new_observations",
      monitoring_state: scheduledCheckDue ? "check_due" : "awaiting_imagery",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: scheduledCheckDue
        ? "Scheduled check reached, but no new satellite passes are available yet"
        : "No new satellite passes since your decision",
      plain_summary:
        evaluationAsOf <= baselineAsOf
          ? `You are viewing ${formatHumanDate(evaluationAsOf)}, which is not after your ${formatHumanDate(baselineAsOf)} decision. Advance the historical date to check later satellite observations.`
          : `No new satellite observations were available between ${formatHumanDate(baselineAsOf)} and ${formatHumanDate(evaluationAsOf)}. Your original decision remains in place.`,
      what_changed: "No new satellite observations have arrived after your original review date.",
      why_outcome: scheduledCheckDue
        ? "Elapsed time alone never reopens an alert—Watchdog waits for actual usable satellite imagery."
        : "Watchdog only re-evaluates decisions when new satellite observations arrive after the original review.",
      scientific_explanation: `Evaluated as of ${evaluationAsOf} against baseline ${baselineAsOf}. Zero post-baseline optical or radar observations were available (reading remains ${currentReading}).`,
    });
  }

  // Gate 2: Post-baseline observations exist, but NONE are usable (e.g. only clouds or <5 twins)
  if (!hasAnyNewUsableEvidence) {
    const cloudCount = newCloudyOpticalDates.length;
    const cloudSummary =
      cloudCount > 0
        ? `${cloudCount} later satellite image${cloudCount === 1 ? " was" : "s were"} hidden by clouds (${newCloudyOpticalDates.map((d) => formatHumanDate(d, "short")).join(", ")})`
        : "Later satellite passes did not have enough clear nearby comparison forests";

    return buildResult({
      outcome: "no_new_usable_evidence",
      monitoring_state: scheduledCheckDue ? "check_due" : "awaiting_imagery",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "No new usable imagery yet",
      plain_summary: `${cloudSummary}. Cloudy or incomplete images can never reopen an alert on their own, so your original decision remains unchanged.`,
      what_changed: `${cloudSummary}. No clear, usable satellite comparison was available through ${formatHumanDate(evaluationAsOf)}.`,
      why_outcome:
        "TwinCheck strictly excludes cloudy or low-quality passes so weather never triggers false reopenings.",
      scientific_explanation: `Checked ${excludedObservations.length} post-baseline observation(s) through ${evaluationAsOf}; all failed usability/twin quality gates (clear >= ${MIN_CLEAR_FRACTION}, matched twins >= ${MIN_MATCHED_TWINS}). Reading unchanged (${currentReading}).`,
    });
  }

  // Useful shared metrics for reason-specific evaluation (using exact integer hundredths of a hectare)
  const opticalItems = eligibleEvidenceItems.filter((i) => i.kind === "optical");
  const latestUsableDate =
    [...newUsableOpticalDates, ...newRadarDates].sort().pop() ?? evaluationAsOf;
  const newClearOpticalCount = Math.max(0, currentClearViews - baselineClearViews);
  const seasonStatus = currentStep?.checks.season.status ?? "not_enough";
  const radarStatus = currentStep?.checks.radar.status ?? "not_enough";
  const cloudStatus = currentStep?.checks.cloud.status ?? "no_view";
  const riverStatus = currentStep?.checks.river.status ?? "unknown";
  const nearbyStatus = currentStep?.checks.nearby.status ?? "not_enough";

  const insideGrowthHundredths =
    baselineLostHaNullable !== null && currentLostHa !== null
      ? toHundredthsHa(currentLostHa) - toHundredthsHa(baselineLostHaNullable)
      : null;
  const nearbyGrowthHundredths =
    baselineNearbyLostHaNullable !== null && currentNearbyLostHa !== null
      ? toHundredthsHa(currentNearbyLostHa) - toHundredthsHa(baselineNearbyLostHaNullable)
      : null;
  const insideGrewByThreshold =
    insideGrowthHundredths !== null && insideGrowthHundredths >= AREA_GROWTH_HUNDREDTHS;
  const nearbyGrewByThreshold =
    nearbyGrowthHundredths !== null && nearbyGrowthHundredths >= AREA_GROWTH_HUNDREDTHS;

  // For non-forest / river / agricultural dismissals: new adjacent clearing (>=0.20 ha growth,
  // or first-ever >=0.20 ha nearby measurement when no baseline nearby area existed).
  const newSignificantNearbyLoss =
    nearbyStatus === "loss_beside_alert" &&
    currentNearbyLostHa !== null &&
    toHundredthsHa(currentNearbyLostHa) >= NEARBY_LOSS_HUNDREDTHS &&
    (baselineNearbyLostHaNullable === null || nearbyGrewByThreshold);

  const usableSummaryText = [
    hasNewUsableOptical
      ? `${newUsableOpticalDates.length} new clear optical pass${newUsableOpticalDates.length === 1 ? "" : "es"} (${newUsableOpticalDates.map((d) => formatHumanDate(d, "short")).join(", ")})`
      : null,
    hasNewUsableRadar
      ? `${newRadarDates.length} new radar pass${newRadarDates.length === 1 ? "" : "es"} (${newRadarDates.map((d) => formatHumanDate(d, "short")).join(", ")})`
      : null,
  ]
    .filter(Boolean)
    .join(" and ");

  // =========================================================================
  // HOLD RULES (Reviewer paused waiting for informative evidence)
  // =========================================================================
  if (action === "hold") {
    const decisiveReadings: EngineReading[] = [
      "loss_supported",
      "no_loss_seen",
      "shared_change",
      "not_forest_before",
    ];
    const isDecisive = decisiveReadings.includes(currentReading);

    if (reasonCode === "insufficient_imagery") {
      const metClearViews =
        hasNewUsableOptical &&
        cloudStatus === "enough_views" &&
        currentTwinsUsed >= MIN_MATCHED_TWINS;
      if (metClearViews || isDecisive) {
        const headline = metClearViews
          ? "New clear satellite images are ready for your review"
          : "New satellite evidence reached a decisive reading";
        const whyText = metClearViews
          ? "Enough clear satellite views have now arrived to revisit your hold and make a grounded decision."
          : `New usable observations (${usableSummaryText}) brought the evidence to a decisive reading ("${PLAIN_READING[currentReading].shortLabel}"), even without additional multi-view optical passes.`;
        return buildResult({
          outcome: "case_reopened",
          monitoring_state: "reopened",
          should_reopen: true,
          needs_another_check: false,
          triggering_evidence: eligibleEvidenceItems,
          plain_headline: headline,
          plain_summary: `You placed this alert on hold on ${formatHumanDate(baselineAsOf)} due to limited clear imagery. Through ${formatHumanDate(evaluationAsOf)}, ${usableSummaryText} arrived, and the evidence now reads "${PLAIN_READING[currentReading].shortLabel}".`,
          what_changed: `${usableSummaryText} became available. ${
            currentLostHa !== null && currentLostHa > 0
              ? `Satellite comparisons now measure about ${currentLostHa.toFixed(2)} ha of vegetation loss inside the outline.`
              : `The satellite evidence is now "${PLAIN_READING[currentReading].label}".`
          }`,
          why_outcome: whyText,
          scientific_explanation: `Hold (${reasonCode}) satisfied as of ${evaluationAsOf} via ${metClearViews ? "enough_clear_optical_views" : "decisive_reading"}: ${usableSummaryText}, clear_views=${currentClearViews} (${cloudStatus}), twins_used=${currentTwinsUsed}, reading=${currentReading}, lost_ha=${currentLostHa ?? "n/a"}.`,
        });
      }

      return buildResult({
        outcome: "more_evidence_required",
        monitoring_state: "more_evidence_required",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "One new observation arrived, but more clear imagery is still needed",
        plain_summary: `New data arrived (${usableSummaryText}), but only ${currentClearViews} clear view${currentClearViews === 1 ? " is" : "s are"} available so far (${PLAIN_READING[currentReading].shortLabel}). Holding for a second confirming clear pass.`,
        what_changed: `${usableSummaryText} arrived, moving the evidence to "${PLAIN_READING[currentReading].shortLabel}".`,
        why_outcome:
          "At least two clear views (or a decisive multi-source reading) are needed before waking up an insufficient-imagery hold.",
        scientific_explanation: `Hold (${reasonCode}) as of ${evaluationAsOf}: clear_views=${currentClearViews} (${cloudStatus}), twins=${currentTwinsUsed}, reading=${currentReading}. Awaiting confirming pass.`,
      });
    }

    if (reasonCode === "single_observation_only") {
      const hasConfirmingPass =
        isDecisive ||
        (hasNewUsableOptical && newClearOpticalCount >= 1 && cloudStatus === "enough_views") ||
        (hasNewUsableRadar && radarStatus === "supports_loss");
      if (hasConfirmingPass) {
        return buildResult({
          outcome: "case_reopened",
          monitoring_state: "reopened",
          should_reopen: true,
          needs_another_check: false,
          triggering_evidence: eligibleEvidenceItems,
          plain_headline: "Follow-up satellite evidence is ready to review",
          plain_summary: `You held this alert on ${formatHumanDate(baselineAsOf)} to confirm a single observation. Follow-up imagery (${usableSummaryText}) now provides a fuller picture ("${PLAIN_READING[currentReading].shortLabel}").`,
          what_changed: `${usableSummaryText} arrived after your hold, bringing total clear views to ${currentClearViews}.`,
          why_outcome:
            "A follow-up satellite pass has arrived so you can now confirm whether the change persisted.",
          scientific_explanation: `Hold (${reasonCode}) satisfied as of ${evaluationAsOf}: new_clear_views=${newClearOpticalCount}, cloud=${cloudStatus}, radar=${radarStatus}, reading=${currentReading}.`,
        });
      }
      return buildResult({
        outcome: "more_evidence_required",
        monitoring_state: "more_evidence_required",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "Awaiting a confirming clear observation",
        plain_summary: `Available follow-up passes through ${formatHumanDate(evaluationAsOf)} have not yet provided a confirming clear comparison.`,
        what_changed: `${usableSummaryText} arrived, but multi-view confirmation is not yet complete.`,
        why_outcome: "Waiting for an additional clear pass to confirm whether the initial change persisted.",
        scientific_explanation: `Hold (${reasonCode}) as of ${evaluationAsOf}: clear_views=${currentClearViews}, cloud=${cloudStatus}, reading=${currentReading}.`,
      });
    }

    if (reasonCode === "insufficient_twins") {
      const metTwinGate =
        hasNewUsableOptical &&
        currentTwinsUsed >= MIN_MATCHED_TWINS &&
        currentReading !== "not_enough_evidence";
      if (metTwinGate || isDecisive) {
        const headline = metTwinGate
          ? "Enough nearby comparison forests are now clear to review"
          : "New satellite evidence reached a decisive reading";
        const summary = metTwinGate
          ? `On ${formatHumanDate(baselineAsOf)}, too few nearby forests could be compared. Through ${formatHumanDate(evaluationAsOf)}, ${currentTwinsUsed} matched nearby forests are now available ("${PLAIN_READING[currentReading].shortLabel}").`
          : `On ${formatHumanDate(baselineAsOf)}, this alert was held due to insufficient comparison forests. Through ${formatHumanDate(evaluationAsOf)}, ${usableSummaryText} reached a decisive reading ("${PLAIN_READING[currentReading].shortLabel}") with ${currentTwinsUsed} matched comparison forest${currentTwinsUsed === 1 ? "" : "s"}.`;
        const whatChanged = metTwinGate
          ? `${usableSummaryText} now includes ${currentTwinsUsed} clear matched comparison forests.`
          : `${usableSummaryText} updated the reading to "${PLAIN_READING[currentReading].shortLabel}" (${currentTwinsUsed} matched comparison forest${currentTwinsUsed === 1 ? "" : "s"} used).`;
        const whyOutcome = metTwinGate
          ? "Comparison forest quality now meets the minimum 5-forest threshold for a reliable review."
          : `The alert reached a decisive classification ("${PLAIN_READING[currentReading].shortLabel}") without requiring 5 matched comparison forests.`;
        return buildResult({
          outcome: "case_reopened",
          monitoring_state: "reopened",
          should_reopen: true,
          needs_another_check: false,
          triggering_evidence: eligibleEvidenceItems,
          plain_headline: headline,
          plain_summary: summary,
          what_changed: whatChanged,
          why_outcome: whyOutcome,
          scientific_explanation: `Hold (${reasonCode}) satisfied as of ${evaluationAsOf} via ${metTwinGate ? "twin_threshold_met" : "decisive_reading"}: twins_used=${currentTwinsUsed} (min=${MIN_MATCHED_TWINS}), reading=${currentReading}.`,
        });
      }
      return buildResult({
        outcome: "more_evidence_required",
        monitoring_state: "more_evidence_required",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "Still too few comparison forests or forested area to decide",
        plain_summary: `Even with later passes through ${formatHumanDate(evaluationAsOf)}, the site still has insufficient matched comparison forests (${currentTwinsUsed}) to reach a reliable reading.`,
        what_changed: "No later pass met the minimum 5-twin comparison requirement.",
        why_outcome: "Insufficient comparison data never triggers reopening on its own.",
        scientific_explanation: `Hold (${reasonCode}) as of ${evaluationAsOf}: twins_used=${currentTwinsUsed}, reading=${currentReading}.`,
      });
    }

    if (reasonCode === "sensor_disagreement_hold") {
      const convergedLoss = seasonStatus === "local_change" && radarStatus === "supports_loss";
      const convergedNoChange =
        (seasonStatus === "no_change" || seasonStatus === "shared_change") &&
        radarStatus === "no_change";
      if (isDecisive || convergedLoss || convergedNoChange) {
        return buildResult({
          outcome: "case_reopened",
          monitoring_state: "reopened",
          should_reopen: true,
          needs_another_check: false,
          triggering_evidence: eligibleEvidenceItems,
          plain_headline: "New sensor evidence is ready to review",
          plain_summary: `You held this alert on ${formatHumanDate(baselineAsOf)} because optical and radar signals disagreed. Through ${formatHumanDate(evaluationAsOf)}, ${usableSummaryText} updated the evidence to "${PLAIN_READING[currentReading].shortLabel}".`,
          what_changed: `${usableSummaryText} updated optical status (${seasonStatus}) and radar status (${radarStatus}).`,
          why_outcome: "New usable sensor observations have clarified the earlier disagreement.",
          scientific_explanation: `Hold (${reasonCode}) satisfied as of ${evaluationAsOf}: optical=${seasonStatus}, radar=${radarStatus}, reading=${currentReading}.`,
        });
      }
      return buildResult({
        outcome: "more_evidence_required",
        monitoring_state: "more_evidence_required",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "Sensors have not yet resolved the disagreement",
        plain_summary: `Passes through ${formatHumanDate(evaluationAsOf)} have not yet resolved the difference between optical and radar signals.`,
        what_changed: `${usableSummaryText} arrived, but sensor evidence remains mixed.`,
        why_outcome: "Waiting for additional clear optical or same-track radar passes.",
        scientific_explanation: `Hold (${reasonCode}) as of ${evaluationAsOf}: optical=${seasonStatus}, radar=${radarStatus}, reading=${currentReading}.`,
      });
    }

    // cause_unclear_hold (and fallback for any other hold reason)
    // Strict separation:
    // 1. Measured growth >= 0.20 ha requires a known (non-null) baseline area.
    // 2. Escalation to loss_supported is evaluated separately.
    // 3. First-time area measurements from a null baseline are explained honestly as new baseline
    //    information rather than fabricated "growth".
    const measuredExpansion = insideGrewByThreshold || nearbyGrewByThreshold;
    const escalatedToLoss =
      currentReading === "loss_supported" && baselineReading !== "loss_supported";
    const firstMeasurementOnly =
      (baselineLostHaNullable === null && currentLostHa !== null) ||
      (baselineNearbyLostHaNullable === null && currentNearbyLostHa !== null);

    const insideGrowthStr =
      insideGrowthHundredths !== null ? `${(insideGrowthHundredths / 100).toFixed(2)} ha` : "n/a (unmeasured baseline)";
    const nearbyGrowthStr =
      nearbyGrowthHundredths !== null ? `${(nearbyGrowthHundredths / 100).toFixed(2)} ha` : "n/a (unmeasured baseline)";

    if (measuredExpansion || escalatedToLoss) {
      const growthParts: string[] = [];
      if (insideGrewByThreshold && insideGrowthHundredths !== null && baselineLostHaNullable !== null && currentLostHa !== null) {
        growthParts.push(
          `inside-outline loss grew by +${(insideGrowthHundredths / 100).toFixed(2)} ha (${baselineLostHaNullable.toFixed(2)} → ${currentLostHa.toFixed(2)} ha)`
        );
      }
      if (nearbyGrewByThreshold && nearbyGrowthHundredths !== null && baselineNearbyLostHaNullable !== null && currentNearbyLostHa !== null) {
        growthParts.push(
          `nearby 100 m loss grew by +${(nearbyGrowthHundredths / 100).toFixed(2)} ha (${baselineNearbyLostHaNullable.toFixed(2)} → ${currentNearbyLostHa.toFixed(2)} ha)`
        );
      }
      return buildResult({
        outcome: "case_reopened",
        monitoring_state: "reopened",
        should_reopen: true,
        needs_another_check: false,
        triggering_evidence: eligibleEvidenceItems,
        plain_headline: measuredExpansion
          ? "Measured vegetation loss expanded by at least 0.20 ha"
          : "Loss evidence strengthened to sustained forest loss",
        plain_summary: measuredExpansion
          ? `You placed this alert on hold on ${formatHumanDate(baselineAsOf)} because the cause was unclear. Subsequent imagery through ${formatHumanDate(evaluationAsOf)} shows measurable expansion (${growthParts.join(" and ")}).`
          : `You placed this alert on hold on ${formatHumanDate(baselineAsOf)} because the cause was unclear. Subsequent imagery through ${formatHumanDate(evaluationAsOf)} strengthened the reading from "${PLAIN_READING[baselineReading].shortLabel}" to "${PLAIN_READING[currentReading].shortLabel}".`,
        what_changed: measuredExpansion
          ? `${usableSummaryText} showed ${growthParts.join(" and ")}.`
          : `New usable imagery (${usableSummaryText}) strengthened the reading from "${PLAIN_READING[baselineReading].shortLabel}" to "${PLAIN_READING[currentReading].shortLabel}" (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha inside` : "loss supported"}).`,
        why_outcome: measuredExpansion
          ? "Measured loss grew by at least 0.20 ha relative to the saved baseline, warranting human reconsideration."
          : "Evidence escalated to sustained forest loss, warranting human reconsideration.",
        scientific_explanation: `Hold (${reasonCode}) triggered as of ${evaluationAsOf} via ${measuredExpansion ? "measured_growth>=0.20ha" : "escalated_to_loss_supported"}: inside_growth=${insideGrowthStr}, nearby_growth=${nearbyGrowthStr}, reading=${baselineReading}->${currentReading}.`,
      });
    }

    if (firstMeasurementOnly) {
      return buildResult({
        outcome: "more_evidence_required",
        monitoring_state: "more_evidence_required",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "First area measurement recorded — awaiting confirmation or expansion",
        plain_summary: `No area measurement was available at your ${formatHumanDate(baselineAsOf)} hold. New imagery (${usableSummaryText}) provides a first measurement (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha inside` : "unmeasured inside"}${currentNearbyLostHa !== null ? `, ${currentNearbyLostHa.toFixed(2)} ha nearby` : ""}), with reading "${PLAIN_READING[currentReading].shortLabel}".`,
        what_changed: `First area measurement recorded (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha inside` : "unmeasured inside"}, ${currentNearbyLostHa !== null ? `${currentNearbyLostHa.toFixed(2)} ha nearby` : "unmeasured nearby"}). Because no baseline area was measured on ${formatHumanDate(baselineAsOf)}, this is new baseline information rather than measured growth.`,
        why_outcome: "A first measurement below sustained loss does not by itself prove 0.20 ha of growth; Watchdog waits for sustained loss or measurable expansion.",
        scientific_explanation: `Hold (${reasonCode}) as of ${evaluationAsOf}: first measurement after null baseline (inside=${currentLostHa ?? "null"}, nearby=${currentNearbyLostHa ?? "null"}), reading=${baselineReading}->${currentReading}.`,
      });
    }

    return buildResult({
      outcome: "expectation_consistent",
      monitoring_state: "expectation_supported",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "No expansion of 0.20 ha or more detected in newer imagery",
      plain_summary: `New usable imagery (${usableSummaryText}) shows no expansion of 0.20 ha or more through ${formatHumanDate(evaluationAsOf)}.`,
      what_changed: `${usableSummaryText} arrived; measured change remained below the 0.20 ha growth threshold (inside: ${insideGrowthStr}, nearby: ${nearbyGrowthStr}).`,
      why_outcome: "Neither inside nor nearby loss grew by 0.20 ha or more, and the reading did not escalate to sustained loss.",
      scientific_explanation: `Hold (${reasonCode}) as of ${evaluationAsOf}: lost_ha=${currentLostHa ?? "null"}, inside_growth=${insideGrowthStr}, nearby_growth=${nearbyGrowthStr}, reading=${currentReading}.`,
    });
  }

  // =========================================================================
  // DISMISSAL RULES (Require relevant contradiction of the recorded expectation)
  // =========================================================================
  const consistentNoLossReadings: EngineReading[] = ["no_loss_seen", "shared_change"];

  // 1. cloud_or_shadow
  if (reasonCode === "cloud_or_shadow") {
    const strongLoss =
      currentReading === "loss_supported" &&
      (hasNewUsableOptical || (hasNewUsableRadar && radarStatus === "supports_loss"));
    if (strongLoss) {
      return buildResult({
        outcome: "case_reopened",
        monitoring_state: "reopened",
        should_reopen: true,
        needs_another_check: false,
        triggering_evidence: eligibleEvidenceItems,
        plain_headline: "This alert needs another look",
        plain_summary: `You dismissed this alert on ${formatHumanDate(baselineAsOf)} because the available images were unclear. New satellite evidence through ${formatHumanDate(latestUsableDate)} now suggests that forest may have been removed.`,
        what_changed: `${usableSummaryText} show a sustained drop in vegetation inside the marked area (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha` : "measured loss"}) while similar nearby forests stayed stable.`,
        why_outcome:
          "The new clear satellite evidence no longer matches the original expectation that the forest remained intact.",
        scientific_explanation: `Rule ${reasonCode} (${WATCHDOG_RULE_VERSION}): baseline ${baselineAsOf} (${baselineReading}) contradicted by ${evaluationAsOf} (${currentReading}, clear_views=${currentClearViews}, twins=${currentTwinsUsed}, lost_ha=${currentLostHa ?? "n/a"}, radar=${radarStatus}).`,
      });
    }
    if (consistentNoLossReadings.includes(currentReading) && hasNewUsableOptical) {
      return buildResult({
        outcome: "expectation_consistent",
        monitoring_state: "expectation_supported",
        should_reopen: false,
        needs_another_check: false,
        plain_headline: "New clear images support your original dismissal",
        plain_summary: `Clear satellite imagery through ${formatHumanDate(latestUsableDate)} shows no forest loss inside the marked area, matching your original expectation.`,
        what_changed: `${usableSummaryText} confirmed intact forest canopy ("${PLAIN_READING[currentReading].shortLabel}").`,
        why_outcome: "Subsequent clear imagery is consistent with your dismissal.",
        scientific_explanation: `Rule ${reasonCode}: new usable optical views (${newUsableOpticalDates.join(", ")}) yielded ${currentReading} with ${currentTwinsUsed} matched twins.`,
      });
    }
    return buildResult({
      outcome: "more_evidence_required",
      monitoring_state: "more_evidence_required",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "Early sign seen, but not yet strong enough to reopen",
      plain_summary: `New imagery (${usableSummaryText}) shows "${PLAIN_READING[currentReading].shortLabel}", which is not yet enough to override your dismissal. Watchdog will keep watching for a confirming pass.`,
      what_changed: `${usableSummaryText} updated the reading to "${PLAIN_READING[currentReading].shortLabel}".`,
      why_outcome:
        "A single preliminary pass can still be affected by haze or noise; sustained confirmation is required to reopen a dismissal.",
      scientific_explanation: `Rule ${reasonCode}: reading=${currentReading} on ${evaluationAsOf} (clear_views=${currentClearViews}, twins=${currentTwinsUsed}) does not yet meet loss_supported threshold.`,
    });
  }

  // 2. seasonal_change (strictly requires a new qualifying post-baseline optical comparison)
  if (reasonCode === "seasonal_change") {
    if (!hasNewUsableOptical) {
      return buildResult({
        outcome: "more_evidence_required",
        monitoring_state: "more_evidence_required",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "Waiting for a new clear optical comparison against nearby forests",
        plain_summary: `Only radar observations arrived through ${formatHumanDate(evaluationAsOf)} (zero new clear optical passes with at least 5 matched forests). Testing a seasonal-change dismissal requires a new qualifying clear optical comparison.`,
        what_changed: `${usableSummaryText} arrived, with no new qualifying optical greenness comparison.`,
        why_outcome:
          "Seasonal-change verification compares optical greenness against matched nearby forests; radar alone cannot reopen a seasonal dismissal.",
        scientific_explanation: `Rule ${reasonCode}: no new qualifying optical pass after ${baselineAsOf} (new_optical=0, new_radar=${newRadarDates.length}); waiting for >=70% clear optical pass with >=${MIN_MATCHED_TWINS} twins.`,
      });
    }

    const latestOpticalItem = opticalItems[opticalItems.length - 1];
    const optTwins = latestOpticalItem?.twins ?? currentTwinsUsed;
    const opticalSummaryText = `${newUsableOpticalDates.length} new clear optical pass${newUsableOpticalDates.length === 1 ? "" : "es"} (${newUsableOpticalDates.map((d) => formatHumanDate(d, "short")).join(", ")})`;
    const localizedContradiction =
      currentReading === "loss_supported" &&
      seasonStatus === "local_change" &&
      optTwins >= MIN_MATCHED_TWINS;
    if (localizedContradiction) {
      return buildResult({
        outcome: "case_reopened",
        monitoring_state: "reopened",
        should_reopen: true,
        needs_another_check: false,
        triggering_evidence: opticalItems,
        plain_headline: "This alert needs another look",
        plain_summary: `You dismissed this alert on ${formatHumanDate(baselineAsOf)} as seasonal change. Newer clear satellite images (${opticalSummaryText}) show the marked forest losing vegetation while ${optTwins} comparable nearby forests stayed relatively stable.`,
        what_changed: `${opticalSummaryText} show a localized vegetation drop (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha` : "sustained drop"}) that did not happen in the ${optTwins} matched nearby forests.`,
        why_outcome:
          "Because comparable nearby forests did not change the same way on newer clear optical passes, seasonal weather no longer explains the drop.",
        scientific_explanation: `Rule ${reasonCode}: localized decline confirmed by ${opticalSummaryText} as of ${evaluationAsOf} (reading=${currentReading}, season=${seasonStatus}, twins=${optTwins}, lost_ha=${currentLostHa ?? "n/a"}).`,
      });
    }
    if (currentReading === "shared_change" || currentReading === "no_loss_seen") {
      return buildResult({
        outcome: "expectation_consistent",
        monitoring_state: "expectation_supported",
        should_reopen: false,
        needs_another_check: false,
        plain_headline: "Nearby forests still match — seasonal dismissal holds",
        plain_summary: `New clear optical observations (${opticalSummaryText}) confirm the alert area continues behaving like its ${optTwins} comparable nearby forests.`,
        what_changed: `${opticalSummaryText} still read "${PLAIN_READING[currentReading].shortLabel}".`,
        why_outcome: "Shared seasonal browning does not contradict a seasonal-change dismissal.",
        scientific_explanation: `Rule ${reasonCode}: new_optical=${newUsableOpticalDates.join(",")}, reading=${currentReading}, season=${seasonStatus}, twins=${optTwins} on ${evaluationAsOf}.`,
      });
    }
    return buildResult({
      outcome: "more_evidence_required",
      monitoring_state: "more_evidence_required",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "More clear comparison passes needed",
      plain_summary: `New imagery (${opticalSummaryText}) is not yet decisive enough to contradict your seasonal-change dismissal.`,
      what_changed: `Current evidence through ${formatHumanDate(evaluationAsOf)} reads "${PLAIN_READING[currentReading].shortLabel}".`,
      why_outcome: "Reopening a seasonal dismissal requires sustained localized decline against at least 5 matched nearby forests.",
      scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, season=${seasonStatus}, twins=${optTwins} on ${evaluationAsOf}.`,
    });
  }

  // 3. river_or_sandbar & 4. previously_nonforest
  if (reasonCode === "river_or_sandbar" || reasonCode === "previously_nonforest") {
    const forestedLossSupported =
      currentReading === "loss_supported" && riverStatus !== "not_forest_before";
    if (forestedLossSupported || newSignificantNearbyLoss) {
      return buildResult({
        outcome: "case_reopened",
        monitoring_state: "reopened",
        should_reopen: true,
        needs_another_check: false,
        triggering_evidence: eligibleEvidenceItems,
        plain_headline: "This alert needs another look",
        plain_summary:
          reasonCode === "river_or_sandbar"
            ? `You dismissed this alert on ${formatHumanDate(baselineAsOf)} as river or sandbar movement. Newer satellite evidence shows vegetation loss affecting previously forested land.`
            : `You dismissed this alert on ${formatHumanDate(baselineAsOf)} as previously non-forested land. Newer satellite evidence shows loss affecting previously forested land or expanding nearby.`,
        what_changed: forestedLossSupported
          ? `${usableSummaryText} support sustained loss (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha` : "measured"}) on pixels classified as forest before the alert.`
          : `${usableSummaryText} show new vegetation loss (${currentNearbyLostHa?.toFixed(2)} ha) within 100 m of the original outline.`,
        why_outcome:
          "New forest loss beyond the original non-forest or water explanation warrants another human review.",
        scientific_explanation: `Rule ${reasonCode}: evaluation=${evaluationAsOf}, reading=${currentReading}, river=${riverStatus}, lost_ha=${currentLostHa ?? "n/a"}, nearby_lost_ha=${currentNearbyLostHa ?? "n/a"} (baseline nearby=${baselineNearbyLostHaNullable !== null ? baselineNearbyLostHaNullable.toFixed(2) : "null"}).`,
      });
    }
    if (
      currentReading === "not_forest_before" ||
      currentReading === "no_loss_seen" ||
      currentReading === "shared_change"
    ) {
      return buildResult({
        outcome: "expectation_consistent",
        monitoring_state: "expectation_supported",
        should_reopen: false,
        needs_another_check: false,
        plain_headline: "Original land-cover explanation still holds",
        plain_summary: `New imagery through ${formatHumanDate(latestUsableDate)} remains consistent with your dismissal (${PLAIN_READING[currentReading].shortLabel}) with no new forest clearing detected.`,
        what_changed: `${usableSummaryText} show no new expansion into forested land.`,
        why_outcome: "No new clearing of previously forested land was detected.",
        scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, river=${riverStatus}, nearby_lost_ha=${currentNearbyLostHa ?? "n/a"} on ${evaluationAsOf}.`,
      });
    }
    return buildResult({
      outcome: "more_evidence_required",
      monitoring_state: "more_evidence_required",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "More evidence needed to check for forest expansion",
      plain_summary: `New observations through ${formatHumanDate(evaluationAsOf)} are not conclusive enough to contradict your dismissal.`,
      what_changed: `${usableSummaryText} read "${PLAIN_READING[currentReading].shortLabel}".`,
      why_outcome: "Waiting for clearer confirmation of whether forested land was affected.",
      scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, river=${riverStatus}, nearby_lost_ha=${currentNearbyLostHa ?? "n/a"}.`,
    });
  }

  // 5. agricultural_activity (honestly discloses lack of parcel boundaries)
  if (reasonCode === "agricultural_activity") {
    const strongIntactForestExpansion =
      (currentReading === "loss_supported" && riverStatus === "forest_before") ||
      newSignificantNearbyLoss;
    if (strongIntactForestExpansion) {
      return buildResult({
        outcome: "case_reopened",
        monitoring_state: "reopened",
        should_reopen: true,
        needs_another_check: false,
        triggering_evidence: eligibleEvidenceItems,
        plain_headline: "This alert needs another look",
        plain_summary: `You dismissed this alert on ${formatHumanDate(baselineAsOf)} as agricultural activity. New satellite evidence through ${formatHumanDate(latestUsableDate)} shows sustained loss on previously dense forest or expansion into adjacent forest.`,
        what_changed: newSignificantNearbyLoss
          ? `New clearing (${currentNearbyLostHa?.toFixed(2)} ha) appeared in the 100 m surrounding band alongside ${currentLostHa?.toFixed(2) ?? "0.00"} ha inside the outline.`
          : `${usableSummaryText} support sustained loss (${currentLostHa?.toFixed(2) ?? "0.00"} ha) on pixels classified as established forest beforehand.`,
        why_outcome:
          "Because TwinCheck does not have farm parcel boundaries, sustained loss in previously forested canopy needs human review to verify whether clearing stayed within existing fields.",
        scientific_explanation: `Rule ${reasonCode} (partial support — no parcel boundaries): evaluation=${evaluationAsOf}, reading=${currentReading}, river=${riverStatus}, lost_ha=${currentLostHa ?? "n/a"}, nearby_lost_ha=${currentNearbyLostHa ?? "n/a"}.`,
      });
    }
    if (currentReading === "loss_supported" || currentReading === "possible_loss") {
      return buildResult({
        outcome: "limited_evidence_manual_review",
        monitoring_state: "ready_for_review",
        should_reopen: false,
        needs_another_check: true,
        plain_headline: "Manual check advised — farm boundaries are not mapped",
        plain_summary: `New imagery (${usableSummaryText}) shows vegetation drop ("${PLAIN_READING[currentReading].shortLabel}"), but TwinCheck does not have farm parcel boundaries to tell automatically whether this stayed inside cultivated land.`,
        what_changed: `${usableSummaryText} show "${PLAIN_READING[currentReading].shortLabel}" on partially forested land.`,
        why_outcome:
          "Returned as a manual-review notice rather than an automatic contradiction because cadastral parcel data is unavailable.",
        scientific_explanation: `Rule ${reasonCode}: limited_evidence_manual_review on ${evaluationAsOf} (reading=${currentReading}, river=${riverStatus}). Parcel boundaries unavailable.`,
      });
    }
    if (
      currentReading === "no_loss_seen" ||
      currentReading === "shared_change" ||
      currentReading === "not_forest_before"
    ) {
      return buildResult({
        outcome: "expectation_consistent",
        monitoring_state: "expectation_supported",
        should_reopen: false,
        needs_another_check: false,
        plain_headline: "New imagery remains consistent with your dismissal",
        plain_summary: `Observations through ${formatHumanDate(latestUsableDate)} show "${PLAIN_READING[currentReading].shortLabel}" with no sustained forest loss or adjacent clearing.`,
        what_changed: `${usableSummaryText} read "${PLAIN_READING[currentReading].shortLabel}".`,
        why_outcome: "No evidence of expansion into established forest was detected.",
        scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, nearby_lost_ha=${currentNearbyLostHa ?? "n/a"}.`,
      });
    }
    return buildResult({
      outcome: "more_evidence_required",
      monitoring_state: "more_evidence_required",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "Evidence is still inconclusive — keeping check pending",
      plain_summary: `Observations through ${formatHumanDate(evaluationAsOf)} remain inconclusive ("${PLAIN_READING[currentReading].shortLabel}") and cannot confirm or refute your agricultural-activity dismissal yet.`,
      what_changed: `${usableSummaryText} arrived, but the overall reading remains "${PLAIN_READING[currentReading].shortLabel}".`,
      why_outcome: "Insufficient evidence is never treated as proof that a dismissal was correct.",
      scientific_explanation: `Rule ${reasonCode}: reading=${currentReading} on ${evaluationAsOf} (not_enough_evidence cannot support dismissal).`,
    });
  }

  // 6. sensor_disagreement
  if (reasonCode === "sensor_disagreement") {
    const resolvedTowardLoss =
      currentReading === "loss_supported" &&
      (hasNewUsableOptical || (seasonStatus === "local_change" && radarStatus === "supports_loss"));
    if (resolvedTowardLoss) {
      return buildResult({
        outcome: "case_reopened",
        monitoring_state: "reopened",
        should_reopen: true,
        needs_another_check: false,
        triggering_evidence: eligibleEvidenceItems,
        plain_headline: "This alert needs another look",
        plain_summary: `You dismissed this alert on ${formatHumanDate(baselineAsOf)} as a sensor disagreement. Subsequent clear satellite observations through ${formatHumanDate(latestUsableDate)} now support forest loss.`,
        what_changed: `${usableSummaryText} resolved the earlier disagreement in favour of sustained vegetation loss (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha` : "measured"}).`,
        why_outcome: "New usable imagery now supports forest loss rather than a single-sensor artifact.",
        scientific_explanation: `Rule ${reasonCode}: resolved toward loss on ${evaluationAsOf} (reading=${currentReading}, optical=${seasonStatus}, radar=${radarStatus}, clear_views=${currentClearViews}).`,
      });
    }
    if (consistentNoLossReadings.includes(currentReading) && hasNewUsableOptical) {
      return buildResult({
        outcome: "expectation_consistent",
        monitoring_state: "expectation_supported",
        should_reopen: false,
        needs_another_check: false,
        plain_headline: "Clear optical images still show intact forest",
        plain_summary: `New clear optical observations through ${formatHumanDate(latestUsableDate)} continue to show intact canopy, supporting your dismissal.`,
        what_changed: `${usableSummaryText} confirmed "${PLAIN_READING[currentReading].shortLabel}".`,
        why_outcome: "Clear optical imagery continues to contradict the original single-sensor trigger.",
        scientific_explanation: `Rule ${reasonCode}: optical confirmation (${newUsableOpticalDates.join(", ")}) remains ${currentReading}.`,
      });
    }
    return buildResult({
      outcome: "more_evidence_required",
      monitoring_state: "more_evidence_required",
      should_reopen: false,
      needs_another_check: true,
      plain_headline: "Disagreement not yet resolved by clear optical imagery",
      plain_summary: `Passes through ${formatHumanDate(evaluationAsOf)} have not yet confirmed forest loss on clear optical imagery.`,
      what_changed: `${usableSummaryText} arrived; current reading is "${PLAIN_READING[currentReading].shortLabel}".`,
      why_outcome: "A radar-only shift without clear optical confirmation does not reopen a sensor-disagreement dismissal.",
      scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, optical=${seasonStatus}, radar=${radarStatus}.`,
    });
  }

  // 7. no_persistent_loss & 8. other_dismiss (conservative structured fallback)
  if (currentReading === "loss_supported") {
    return buildResult({
      outcome: "case_reopened",
      monitoring_state: "reopened",
      should_reopen: true,
      needs_another_check: false,
      triggering_evidence: eligibleEvidenceItems,
      plain_headline: "This alert needs another look",
      plain_summary: `You dismissed this alert on ${formatHumanDate(baselineAsOf)} (${reasonLabel.toLowerCase()}). Subsequent satellite evidence through ${formatHumanDate(latestUsableDate)} now supports sustained forest loss.`,
      what_changed: `${usableSummaryText} show a sustained vegetation decline (${currentLostHa !== null ? `${currentLostHa.toFixed(2)} ha` : "measured"}) compared with ${currentTwinsUsed} nearby forests.`,
      why_outcome:
        "Sustained vegetation loss in newer usable imagery contradicts the original expectation.",
      scientific_explanation: `Rule ${reasonCode}: baseline ${baselineAsOf} (${baselineReading}) contradicted by ${evaluationAsOf} (${currentReading}, clear_views=${currentClearViews}, twins=${currentTwinsUsed}, lost_ha=${currentLostHa ?? "n/a"}, radar=${radarStatus}).`,
    });
  }

  if (
    consistentNoLossReadings.includes(currentReading) ||
    currentReading === "not_forest_before"
  ) {
    return buildResult({
      outcome: "expectation_consistent",
      monitoring_state: "expectation_supported",
      should_reopen: false,
      needs_another_check: false,
      plain_headline: "New observations remain consistent with your dismissal",
      plain_summary: `Subsequent usable satellite evidence through ${formatHumanDate(latestUsableDate)} continues to show "${PLAIN_READING[currentReading].shortLabel}".`,
      what_changed: `${usableSummaryText} show no sustained forest loss.`,
      why_outcome: "New usable evidence supports your original decision.",
      scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, clear_views=${currentClearViews}, twins=${currentTwinsUsed} on ${evaluationAsOf}.`,
    });
  }

  return buildResult({
    outcome: "more_evidence_required",
    monitoring_state: "more_evidence_required",
    should_reopen: false,
    needs_another_check: true,
    plain_headline: "More satellite evidence is still needed",
    plain_summary: `New observations (${usableSummaryText}) show "${PLAIN_READING[currentReading].shortLabel}", which is not yet strong enough to reopen your dismissal.`,
    what_changed: `${usableSummaryText} updated the evidence to "${PLAIN_READING[currentReading].shortLabel}".`,
    why_outcome: "Sustained multi-observation confirmation is required before reopening a dismissed alert.",
    scientific_explanation: `Rule ${reasonCode}: reading=${currentReading}, clear_views=${currentClearViews}, twins=${currentTwinsUsed} on ${evaluationAsOf}.`,
  });
}

/**
 * Helper to find the next archived observation & timeline dates strictly after `currentAsOf`
 * for the Historical Watchdog Replay UI controls.
 * Distinguishes actual newly available satellite observations (optical or radar) from
 * non-imagery timeline events (outline growth, fire hotspots, archive end).
 */
export function getNextReplayTargets(caseData: CaseDetail, currentAsOf: string): {
  nextObservationDate: string | null;
  nextUsableImageDate: string | null;
  nextTimelineEventDate: string | null;
  latestDate: string;
} {
  const nextStep = caseData.timeline.find((s) => s.as_of > currentAsOf);

  // Collect exact availability dates (max(date, known_date)) of all optical & radar passes
  const sensorAvailDates: string[] = [];
  for (const o of caseData.observations) {
    const avail = o.known_date > o.date ? o.known_date : o.date;
    if (avail > currentAsOf) sensorAvailDates.push(avail);
  }
  for (const rs of caseData.radar_series) {
    for (const pt of rs.points) {
      if (!pt.known_date) continue;
      const avail = pt.known_date > pt.date ? pt.known_date : pt.date;
      if (avail > currentAsOf) sensorAvailDates.push(avail);
    }
  }
  sensorAvailDates.sort();

  let nextSatelliteObservationDate: string | null = null;
  if (sensorAvailDates.length > 0) {
    const firstSensorDate = sensorAvailDates[0]!;
    const matchingStep = caseData.timeline.find((s) => s.as_of >= firstSensorDate);
    nextSatelliteObservationDate = matchingStep?.as_of ?? null;
  }

  // Find next timeline step where a newly available qualifying optical comparison (>=70% clear, >=5 twins) appears
  let nextUsableDate: string | null = null;
  const currentStep = getStepAtOrBefore(caseData.timeline, currentAsOf);
  const seenQualifying = new Set(
    (currentStep?.optical ?? [])
      .filter((r) => r.clear >= MIN_CLEAR_FRACTION && r.twins >= MIN_MATCHED_TWINS && typeof r.gap === "number")
      .map((r) => r.date)
  );
  for (const step of caseData.timeline) {
    if (step.as_of <= currentAsOf) continue;
    if (step.optical) {
      const hasNewQualifying = step.optical.some((r) => {
        const knownDate = r.known_at.slice(0, 10);
        return (
          (r.date > currentAsOf || knownDate > currentAsOf) &&
          knownDate <= step.as_of &&
          r.clear >= MIN_CLEAR_FRACTION &&
          r.twins >= MIN_MATCHED_TWINS &&
          typeof r.gap === "number" &&
          !seenQualifying.has(r.date)
        );
      });
      if (hasNewQualifying) {
        nextUsableDate = step.as_of;
        break;
      }
    } else if (
      step.last_optical &&
      step.last_optical.date > currentAsOf &&
      step.last_optical.clear >= MIN_CLEAR_FRACTION &&
      step.last_optical.twins >= MIN_MATCHED_TWINS &&
      typeof step.last_optical.gap === "number"
    ) {
      nextUsableDate = step.as_of;
      break;
    }
  }

  return {
    nextObservationDate: nextSatelliteObservationDate,
    nextUsableImageDate: nextUsableDate,
    nextTimelineEventDate: nextStep?.as_of ?? null,
    latestDate: caseData.defaults.as_of,
  };
}
