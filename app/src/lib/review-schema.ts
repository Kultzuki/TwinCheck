import type { AnnotationCategory, DecisionAction, EngineReading } from "./types";

export interface ReasonOption {
  code: string;
  label: string;
  description: string;
  defaultExpectedOutcome?: string;
  reopenTriggerHint?: string;
  defaultFollowUpDays?: number;
}

export const DISMISS_REASONS: ReasonOption[] = [
  {
    code: "cloud_or_shadow",
    label: "Cloud or cloud shadow",
    description: "Alert coincided with cloud cover or shadow and clear follow-up imagery shows intact forest.",
    defaultExpectedOutcome: "Future clear observations should continue to show intact forest canopy.",
    reopenTriggerHint: "Reopen if a clear post-dismissal optical or radar check shows sustained local vegetation loss.",
    defaultFollowUpDays: 14,
  },
  {
    code: "seasonal_change",
    label: "Seasonal vegetation change",
    description: "Alert area browned at the same rate as comparable nearby undisturbed forest twins.",
    defaultExpectedOutcome: "The alert area should continue to change in step with its matched spatial twins.",
    reopenTriggerHint: "Reopen if the alert area drops significantly below its matched twins on future clear dates.",
    defaultFollowUpDays: 21,
  },
  {
    code: "river_or_sandbar",
    label: "River or sandbar movement",
    description: "Water level shifts or exposed river sediment rather than clearing of established forest.",
    defaultExpectedOutcome: "Area remains river channel or seasonal sandbar with no adjacent forest loss.",
    reopenTriggerHint: "Reopen if new loss expands into adjacent forested bank.",
    defaultFollowUpDays: 30,
  },
  {
    code: "previously_nonforest",
    label: "Previously nonforest / existing opening",
    description: "Land was already open, bare, or non-forested before the alert date.",
    defaultExpectedOutcome: "No new clearing expands into surrounding intact forest canopy.",
    reopenTriggerHint: "Reopen if loss extends into previously forested pixels.",
    defaultFollowUpDays: 30,
  },
  {
    code: "agricultural_activity",
    label: "Agricultural activity / crop cycle",
    description: "Observed vegetation drop matches harvesting or rotation on previously cultivated land.",
    defaultExpectedOutcome: "Vegetation changes remain confined to existing agricultural parcel boundaries.",
    reopenTriggerHint: "Reopen if clearing expands beyond the cultivated parcel into adjacent forest.",
    defaultFollowUpDays: 30,
  },
  {
    code: "sensor_disagreement",
    label: "Sensor artifact / radar disagreement",
    description: "Single-sensor trigger (e.g., radar on steep terrain) contradicted by clear optical imagery.",
    defaultExpectedOutcome: "Clear optical observations should continue to show intact canopy.",
    reopenTriggerHint: "Reopen if clear optical imagery later confirms local vegetation drop.",
    defaultFollowUpDays: 21,
  },
  {
    code: "no_persistent_loss",
    label: "No persistent loss observed",
    description: "Multiple clear observations after the alert show no sustained forest canopy loss.",
    defaultExpectedOutcome: "Future clear observations should remain consistent with pre-alert forest baseline.",
    reopenTriggerHint: "Reopen if two clear views or optical + radar support new local loss.",
    defaultFollowUpDays: 21,
  },
  {
    code: "other_dismiss",
    label: "Other documented reason",
    description: "Another evidence-backed reason explained in the reviewer note.",
    defaultExpectedOutcome: "No sustained forest loss appears in subsequent usable satellite observations.",
    reopenTriggerHint: "Reopen if new usable evidence contradicts this dismissal.",
    defaultFollowUpDays: 21,
  },
];

export const HOLD_REASONS: ReasonOption[] = [
  {
    code: "insufficient_imagery",
    label: "Insufficient clear imagery (cloud cover)",
    description: "Clouds or shadows hide the site; wait for at least two clear observations before deciding.",
    defaultExpectedOutcome: "Re-evaluate automatically once clear Sentinel-2 or usable radar passes arrive.",
    reopenTriggerHint: "Wake up on next clear (>=70% unobstructed) optical view or completed radar pass.",
    defaultFollowUpDays: 10,
  },
  {
    code: "single_observation_only",
    label: "Single observation — awaiting confirmation",
    description: "Possible change seen on one pass; holding to confirm persistence before escalating or dismissing.",
    defaultExpectedOutcome: "Confirm whether vegetation drop persists on the next clear pass.",
    reopenTriggerHint: "Wake up on next clear optical observation or radar confirmation.",
    defaultFollowUpDays: 10,
  },
  {
    code: "insufficient_twins",
    label: "Too few matched spatial twins / low confidence",
    description: "Fewer than 5 eligible undisturbed twins or very small forested footprint.",
    defaultExpectedOutcome: "Re-assess with higher-resolution context or additional post-alert dates.",
    reopenTriggerHint: "Wake up when additional usable imagery becomes available.",
    defaultFollowUpDays: 14,
  },
  {
    code: "sensor_disagreement_hold",
    label: "Optical and radar signals disagree",
    description: "Independent sensors do not yet agree; holding for an additional clear pass.",
    defaultExpectedOutcome: "Resolve discrepancy with next clear optical and same-track radar observations.",
    reopenTriggerHint: "Wake up when optical and radar converge or next clear date arrives.",
    defaultFollowUpDays: 14,
  },
  {
    code: "cause_unclear_hold",
    label: "Change visible, cause unclear",
    description: "Small or narrow opening observed but imagery alone cannot determine cause.",
    defaultExpectedOutcome: "Monitor for expansion on subsequent clear imagery.",
    reopenTriggerHint: "Wake up if affected area grows on later dates.",
    defaultFollowUpDays: 14,
  },
];

export const ESCALATE_REASONS: ReasonOption[] = [
  {
    code: "persistent_vegetation_loss",
    label: "Persistent vegetation loss (authorisation unknown)",
    description: "Sustained canopy drop across multiple clear observations compared with undisturbed twins.",
  },
  {
    code: "suspected_clearing",
    label: "Suspected forest clearing (authorisation unknown)",
    description: "Visible clearing of previously forested land; authorisation cannot be determined from imagery.",
  },
  {
    code: "suspected_mining",
    label: "Suspected mining disturbance (authorisation unknown)",
    description: "Exposed bare earth / pits spreading along waterways or forest interior.",
  },
  {
    code: "protected_area_disturbance",
    label: "Protected-area disturbance",
    description: "Confirmed vegetation loss inside a mapped reserve or conservation area.",
  },
  {
    code: "nearby_clearing_investigation",
    label: "Nearby clearing requiring investigation",
    description: "Substantial visible forest loss immediately beside the original alert boundary.",
  },
  {
    code: "contradictory_evidence_review",
    label: "Contradictory / withdrawn alert needing review",
    description: "Visible vegetation loss despite alert withdrawal or conflicting upstream confidence.",
  },
];

export function getReasonsForAction(action: DecisionAction): ReasonOption[] {
  if (action === "escalate") return ESCALATE_REASONS;
  if (action === "dismiss") return DISMISS_REASONS;
  return HOLD_REASONS;
}

export const ANNOTATION_CATEGORIES: Array<{
  value: AnnotationCategory;
  label: string;
  color: string;
}> = [
  { value: "suspected_clearing", label: "Suspected clearing", color: "#dc2626" },
  { value: "cloud_obstruction", label: "Cloud obstruction", color: "#64748b" },
  { value: "river_change", label: "River / sandbar change", color: "#0284c7" },
  { value: "agricultural_field", label: "Agricultural field", color: "#ca8a04" },
  { value: "existing_opening", label: "Existing opening", color: "#7c3aed" },
  { value: "needs_investigation", label: "Area requiring investigation", color: "#ea580c" },
  { value: "other", label: "Other observation", color: "#0f766e" },
];

export const READING_META: Record<
  EngineReading,
  {
    label: string;
    shortLabel: string;
    tone: "danger" | "warning" | "neutral" | "positive" | "info";
    description: string;
  }
> = {
  loss_supported: {
    label: "Loss supported",
    shortLabel: "Loss supported",
    tone: "danger",
    description: "Persistent local vegetation drop confirmed against matched forest twins (and/or radar).",
  },
  possible_loss: {
    label: "Possible loss",
    shortLabel: "Possible loss",
    tone: "warning",
    description: "Single clear optical pass or radar pass suggests loss; awaiting confirmation.",
  },
  not_enough_evidence: {
    label: "Not enough evidence",
    shortLabel: "Insufficient",
    tone: "info",
    description: "Too few clear observations, matched twins, or forested pixels to make a call.",
  },
  shared_change: {
    label: "Shared seasonal change",
    shortLabel: "Shared change",
    tone: "neutral",
    description: "Alert area browned together with comparable undisturbed forest nearby.",
  },
  no_loss_seen: {
    label: "No loss seen",
    shortLabel: "No loss seen",
    tone: "positive",
    description: "Multiple clear views show canopy stayed consistent with matched forest twins.",
  },
  not_forest_before: {
    label: "Not forest before",
    shortLabel: "Not forest",
    tone: "neutral",
    description: "Less than 30% of the alert outline was green closed forest prior to the alert.",
  },
};

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2025, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}
