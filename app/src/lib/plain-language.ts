import type {
  CaseDetail,
  CaseSummary,
  DecisionAction,
  EngineChecks,
  EngineReading,
  OpticalEngineRow,
  TimelineStep,
  WorkflowStatus,
} from "./types";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Formats YYYY-MM-DD as "October 25, 2025" (or short "Oct 25"). */
export function formatHumanDate(iso: string | null | undefined, style: "long" | "short" = "long"): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "Unknown date";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const monthIdx = (m ?? 1) - 1;
  if (style === "short") {
    return `${MONTHS_SHORT[monthIdx] ?? ""} ${d}`;
  }
  return `${MONTHS[monthIdx] ?? ""} ${d}, ${y}`;
}

/** Human-friendly area phrasing ("about 2.08 hectares", or "< 0.1 hectares"). */
export function formatHectares(ha: number | null | undefined): string {
  if (ha === null || ha === undefined) return "Not measured yet";
  if (ha === 0) return "0 hectares";
  return `${ha.toFixed(2)} ha`;
}

/** Readable cloud visibility phrasing instead of raw percentages alone. */
export function describeVisibility(clearFrac: number): {
  label: string;
  shortLabel: string;
  tone: "clear" | "partial" | "cloudy";
} {
  if (clearFrac >= 0.85) return { label: "Clear view", shortLabel: "Clear", tone: "clear" };
  if (clearFrac >= 0.7) return { label: "Mostly clear", shortLabel: "Mostly clear", tone: "clear" };
  if (clearFrac >= 0.3) return { label: "Partially cloudy", shortLabel: "Partly cloudy", tone: "partial" };
  return { label: "Hidden by clouds", shortLabel: "Cloudy", tone: "cloudy" };
}

/** Plain-English label for what the satellite evidence suggests (never raw enum strings). */
export const PLAIN_READING: Record<
  EngineReading,
  {
    label: string;
    shortLabel: string;
    tone: "danger" | "warning" | "info" | "positive" | "neutral";
    summary: string;
  }
> = {
  loss_supported: {
    label: "Evidence suggests forest loss",
    shortLabel: "Likely forest loss",
    tone: "danger",
    summary:
      "Multiple clear satellite views show trees losing greenness here while similar nearby forests stayed stable.",
  },
  possible_loss: {
    label: "Early sign of possible forest loss",
    shortLabel: "Possible forest loss",
    tone: "warning",
    summary:
      "One observation suggests a drop in vegetation, but another clear view is needed to confirm it.",
  },
  not_enough_evidence: {
    label: "More evidence needed",
    shortLabel: "More evidence needed",
    tone: "info",
    summary:
      "Clouds, limited forest area, or too few comparable nearby forests prevent a reliable conclusion right now.",
  },
  shared_change: {
    label: "Nearby forests changed the same way",
    shortLabel: "Similar to nearby forest",
    tone: "neutral",
    summary:
      "This area became less green at the same pace as similar undisturbed forests nearby, pointing to seasonal weather.",
  },
  no_loss_seen: {
    label: "No clear forest loss observed",
    shortLabel: "No loss observed",
    tone: "positive",
    summary:
      "Clear satellite views after the alert show the forest canopy stayed consistent with similar nearby forests.",
  },
  not_forest_before: {
    label: "Area was not forest before the alert",
    shortLabel: "Not forest beforehand",
    tone: "neutral",
    summary:
      "Before the alert, most of this area was already open ground, water, or river sandbar rather than dense forest.",
  },
};

export const PLAIN_WORKFLOW_STATUS: Record<
  WorkflowStatus,
  { label: string; shortLabel: string; description: string }
> = {
  pending: {
    label: "Not yet reviewed",
    shortLabel: "Needs review",
    description: "Waiting for a human reviewer to inspect the evidence and record a decision.",
  },
  escalated: {
    label: "Flagged for investigation",
    shortLabel: "Flagged",
    description: "A reviewer marked this alert for further follow-up.",
  },
  hold: {
    label: "Waiting for more evidence",
    shortLabel: "Waiting",
    description: "A reviewer placed this alert on hold until clearer or newer satellite images are available.",
  },
  dismissed: {
    label: "Dismissed",
    shortLabel: "Dismissed",
    description: "A reviewer concluded this alert does not need investigation right now and recorded what to check next.",
  },
  reopened: {
    label: "Reopened for review",
    shortLabel: "Reopened",
    description: "Watchdog found new satellite evidence that contradicts or updates an earlier dismissal or hold.",
  },
};

export const PLAIN_PRIORITY_TIER: Record<
  "Urgent" | "High" | "Standard" | "Low",
  { label: string; hint: string }
> = {
  Urgent: {
    label: "Urgent review",
    hint: "Ranked near the top due to strong change signals, protected-area overlap, or affected area size.",
  },
  High: {
    label: "High priority",
    hint: "Shows meaningful vegetation change or contradictory signals worth checking soon.",
  },
  Standard: {
    label: "Standard priority",
    hint: "Moderate urgency—worth reviewing once urgent and high-priority alerts are handled.",
  },
  Low: {
    label: "Lower priority",
    hint: "Current imagery does not show strong signs of new forest clearing.",
  },
};

/** Clean English name for Spanish protected-area names where helpful, preserving official name. */
export function formatPlaceName(protectedAreas: string[], waterM: number | null | undefined, riverStatus?: string): string {
  if (protectedAreas.length > 0) {
    const first = protectedAreas[0]!;
    if (first === "Reserva Nacional Tambopata") return "Tambopata National Reserve";
    if (first === "Reserva Comunal Amarakaeri") return "Amarakaeri Communal Reserve";
    return first;
  }
  if (riverStatus === "not_forest_before" || (waterM !== null && waterM !== undefined && waterM < 80)) {
    return "riverside Madre de Dios";
  }
  return "Madre de Dios";
}

/** Dynamically builds a plain-English headline for any alert based strictly on its actual evidence. */
export function buildAlertHeadline(
  reading: EngineReading,
  protectedAreas: string[],
  waterM: number | null | undefined,
  riverStatus?: string
): string {
  const place = formatPlaceName(protectedAreas, waterM, riverStatus);
  switch (reading) {
    case "loss_supported":
      return `Possible forest clearing in ${place}`;
    case "possible_loss":
      return `Unconfirmed vegetation change in ${place}`;
    case "shared_change":
      return `Seasonal greenness change in ${place}`;
    case "not_forest_before":
      return `Non-forest or river change in ${place}`;
    case "not_enough_evidence":
      return `Unclear alert needing review in ${place}`;
    case "no_loss_seen":
      return `Forest appears intact in ${place}`;
  }
}

/** One-sentence plain-English reason for an alert's priority in the Alerts queue. */
export function buildQueuePlainReason(c: CaseSummary): string {
  const inPark = c.protected.length > 0 ? ` inside ${formatPlaceName(c.protected, null)}` : "";
  if (c.reading === "loss_supported") {
    const lostTxt = c.lost_ha !== null ? `About ${c.lost_ha.toFixed(2)} ha of forest loss detected` : "Sustained forest loss detected";
    const extra =
      c.nearby_lost_ha !== null && c.nearby_lost_ha >= 0.2
        ? `, with ${c.nearby_lost_ha.toFixed(2)} ha of additional change nearby`
        : "";
    const wdNote =
      c.withdrawn_frac >= 0.5
        ? " — even though the alert provider later withdrew this alert."
        : ".";
    return `${lostTxt}${inPark}${extra}${wdNote}`;
  }
  if (c.reading === "not_enough_evidence") {
    return `Too few clear forest pixels or comparison areas${inPark} to decide automatically — needs a human check.`;
  }
  if (c.reading === "shared_change") {
    return `Greenness dropped together with comparable nearby forests${inPark}, suggesting seasonal weather rather than clearing.`;
  }
  if (c.reading === "not_forest_before") {
    return `Satellite history shows this area was not established forest before the alert (likely river sandbar or open ground).`;
  }
  return `Clear follow-up satellite views${inPark} do not show persistent forest loss inside the marked area.`;
}

/** Dynamic 2–3 sentence plain-English narrative for the top of the Investigation Workspace. */
export function buildCaseNarrative(caseData: CaseDetail, step: TimelineStep): {
  headline: string;
  summary: string;
  comparisonTakeaway: string;
} {
  const place = formatPlaceName(caseData.protected, caseData.water_m, step.checks.river.status);
  const headline = buildAlertHeadline(
    step.reading,
    caseData.protected,
    caseData.water_m,
    step.checks.river.status
  );
  const datedOutlineHa =
    step.outline_ha ?? caseData.outlines[step.outline_date]?.area_ha ?? caseData.area_ha;
  const totalMatched = step.twins_total ?? caseData.twins.length;

  let summary = "";
  if (step.reading === "loss_supported") {
    const insideText =
      step.lost_ha !== null
        ? `Satellite images suggest that approximately ${step.lost_ha.toFixed(2)} hectares of forest were lost inside the marked area (out of ${step.forest_ha.toFixed(2)} hectares that were forested beforehand).`
        : `Satellite images show sustained vegetation loss inside the marked area.`;
    const nearbyText =
      step.checks.nearby.lost_ha !== null && step.checks.nearby.lost_ha >= 0.2
        ? ` Another ${step.checks.nearby.lost_ha.toFixed(2)} hectares of vegetation change were detected immediately beside the marked area (reported separately).`
        : "";
    summary = `${insideText}${nearbyText}`;
  } else if (step.reading === "possible_loss") {
    summary = `An early observation suggests possible vegetation loss inside the marked area (${step.forest_ha.toFixed(2)} hectares forested beforehand), but at least one more clear satellite view is needed to confirm whether the change persists.`;
  } else if (step.reading === "shared_change") {
    summary = `Although the marked area in ${place} became less green after ${formatHumanDate(caseData.first_date)}, nearby undisturbed forests changed by a very similar amount — suggesting dry-season leaf browning rather than tree cutting.`;
  } else if (step.reading === "not_forest_before") {
    summary = `Before the alert on ${formatHumanDate(caseData.first_date)}, less than 30% of the marked outline was dense forest (${step.forest_ha.toFixed(2)} ha of ${datedOutlineHa.toFixed(2)} ha). Changes here likely reflect water levels, sandbars, or already-open land.`;
  } else if (step.reading === "not_enough_evidence") {
    summary =
      totalMatched < 5
        ? `Only ${step.forest_ha.toFixed(2)} hectares of established forest were inside this outline and fewer than 5 comparable nearby forests were available, so there is not enough evidence to make an automated call.`
        : `By ${formatHumanDate(step.as_of)}, clouds or limited passes prevented enough clear satellite views to judge whether forest was lost.`;
  } else {
    summary = `Clear satellite views available through ${formatHumanDate(step.as_of)} show no persistent forest loss inside the marked area (${step.forest_ha.toFixed(2)} hectares forested beforehand).`;
  }

  // Plain-English comparison takeaway (always distinguishing matched vs clear twins on this date)
  const clearUsed = step.twins_used;
  let comparisonTakeaway = "";
  if (totalMatched < 5) {
    comparisonTakeaway =
      totalMatched === 0
        ? "No comparable undisturbed forests could be matched for this area."
        : `Only ${totalMatched} comparable nearby forest area${totalMatched === 1 ? "" : "s"} could be matched (at least 5 are required for a reliable comparison).`;
  } else if (step.checks.season.status === "local_change") {
    comparisonTakeaway = `The marked area became much less green while ${clearUsed} cloud-free comparison forests nearby stayed relatively stable (out of ${totalMatched} matched areas). This makes a purely seasonal explanation less likely.`;
  } else if (step.checks.season.status === "shared_change") {
    comparisonTakeaway = `The marked area and ${clearUsed} comparable forests nearby browned together on the same dates, pointing to a wider seasonal weather effect.`;
  } else if (step.checks.season.status === "no_change") {
    comparisonTakeaway = `Both the marked area and ${clearUsed} cloud-free comparison forests nearby remained green and stable.`;
  } else {
    comparisonTakeaway = `${totalMatched} comparable nearby forests are ready for comparison once a cloud-free satellite view arrives.`;
  }

  return { headline, summary, comparisonTakeaway };
}

export type QuestionVerdict = "supports_loss" | "alternative" | "inconclusive" | "context";

export interface QuestionEvidenceItem {
  id: string;
  group: "supporting" | "alternatives" | "inconclusive" | "context";
  question: string;
  answerHeadline: string;
  statusLabel: string;
  verdict: QuestionVerdict;
  explanation: string;
  whyItMatters: string;
  limitation: string | null;
  observedWhen: string;
  source: string;
  measurements: Array<{ label: string; value: string }>;
}

/**
 * Organizes all satellite evidence into human-readable questions and meaningful groups,
 * strictly filtered to `step.as_of` (zero future evidence leakage).
 */
export function buildQuestionEvidence(
  caseData: CaseDetail,
  step: TimelineStep,
  opticalUpToDate: OpticalEngineRow[]
): QuestionEvidenceItem[] {
  const checks: EngineChecks = step.checks;
  const datedOutlineHa =
    step.outline_ha ?? caseData.outlines[step.outline_date]?.area_ha ?? caseData.area_ha;
  const totalMatched = step.twins_total ?? caseData.twins.length;

  // Strictly separate latest acquisition, latest clear pass (>=70% clear), and latest valid comparison (>=70% clear & >=5 twins)
  const latestAcq = step.last_optical ?? opticalUpToDate[opticalUpToDate.length - 1] ?? null;
  const latestClear =
    step.last_clear_optical ??
    [...opticalUpToDate].reverse().find((r) => r.clear >= 0.7) ??
    null;
  const latestJudged =
    step.last_judged_optical ??
    [...opticalUpToDate].reverse().find((r) => typeof r.gap === "number" && r.twins >= 5) ??
    null;

  const asOfHuman = formatHumanDate(step.as_of);
  const judgedRows = opticalUpToDate.filter((r) => typeof r.gap === "number" && r.twins >= 5);
  const judgedCount = judgedRows.length;
  const items: QuestionEvidenceItem[] = [];

  // 1. Optical vegetation change (derived strictly from eligible optical comparisons — cloudy passes stay inconclusive)
  const opticalInconclusive =
    step.reading === "not_enough_evidence" ||
    step.reading === "possible_loss" ||
    !latestJudged;

  const optGroup: QuestionEvidenceItem["group"] =
    step.reading === "loss_supported" && latestJudged
      ? "supporting"
      : opticalInconclusive
      ? "inconclusive"
      : "alternatives";

  let optAnswerHeadline: string;
  let optStatusLabel: string;
  let optVerdict: QuestionVerdict;
  let optExplanation: string;

  if (step.reading === "loss_supported" && latestJudged) {
    optAnswerHeadline = `Yes — about ${step.lost_ha?.toFixed(2) ?? "—"} ha lost greenness across clear views`;
    optStatusLabel = "Supports forest loss";
    optVerdict = "supports_loss";
    optExplanation = `Clear optical satellite images detected a sustained drop in vegetation greenness over ${step.lost_ha?.toFixed(2) ?? "—"} hectares inside the marked area (first seen ${formatHumanDate(step.first_loss_seen)}).`;
  } else if (step.reading === "possible_loss") {
    optAnswerHeadline = "Possibly — early signal seen, not yet confirmed by optical persistence";
    optStatusLabel = "Unconfirmed change";
    optVerdict = "inconclusive";
    optExplanation = `Available evidence through ${asOfHuman} suggests a possible vegetation drop, but TwinCheck requires sustained multi-view confirmation before treating loss as supported.`;
  } else if (step.reading === "not_enough_evidence" || !latestJudged) {
    optStatusLabel = "More imagery needed";
    optVerdict = "inconclusive";
    if (!latestAcq) {
      optAnswerHeadline = "Not yet known — no post-alert optical satellite pass available yet";
      optExplanation = `No post-alert optical satellite pass was available yet by ${asOfHuman}.`;
    } else if (!latestClear) {
      optAnswerHeadline = `Not yet known — clouds blocked optical views (${Math.round(latestAcq.clear * 100)}% clear on latest pass)`;
      optExplanation = `The latest satellite pass on ${formatHumanDate(latestAcq.date)} was only ${Math.round(latestAcq.clear * 100)}% clear (at least 70% clear is required). Cloudy passes are never counted as evidence for or against forest loss.`;
    } else if (judgedCount === 0) {
      optAnswerHeadline = "Not yet known — clear pass lacked enough clear comparison forests";
      optExplanation = `Although ${formatHumanDate(latestClear.date)} was ${Math.round(latestClear.clear * 100)}% clear over the alert, fewer than 5 matched nearby forests were clear on that date, so no reliable optical comparison could be made.`;
    } else if (latestJudged) {
      optAnswerHeadline = `Not yet confirmed — only ${judgedCount} clear comparable view${judgedCount === 1 ? "" : "s"} so far`;
      optExplanation = `By ${asOfHuman}, only ${judgedCount} qualifying optical comparison (${formatHumanDate(latestJudged.date)}) was available; at least 2 clear comparable views are needed to conclude no forest loss occurred.`;
    } else {
      optAnswerHeadline = "Not yet confirmed — additional clear comparable views needed";
      optExplanation = `By ${asOfHuman}, insufficient qualifying optical comparisons were available to confirm or rule out forest loss.`;
    }
  } else {
    optAnswerHeadline = "No — clear images show greenness stayed close to normal";
    optStatusLabel = "Weakens loss claim";
    optVerdict = "alternative";
    optExplanation = `On the latest qualifying clear comparison (${formatHumanDate(latestJudged.date)}, ${Math.round(latestJudged.clear * 100)}% clear with ${latestJudged.twins} matched forests), vegetation inside the previously forested outline did not show a persistent local drop.`;
  }

  const optObservedWhen = latestJudged
    ? `Latest valid comparison: ${formatHumanDate(latestJudged.date)} (available ${formatHumanDate(latestJudged.known_at.slice(0, 10))})`
    : latestClear
    ? `Latest clear pass: ${formatHumanDate(latestClear.date)} (insufficient twins for comparison)`
    : latestAcq
    ? `Latest pass: ${formatHumanDate(latestAcq.date)} (${Math.round(latestAcq.clear * 100)}% clear — not usable)`
    : `Checked through ${asOfHuman}`;

  items.push({
    id: "optical",
    group: optGroup,
    question: "Did the forest become noticeably less green?",
    answerHeadline: optAnswerHeadline,
    statusLabel: optStatusLabel,
    verdict: optVerdict,
    explanation: optExplanation,
    whyItMatters:
      "Satellite images measure how green healthy tree canopy is. When trees are removed, bare soil or cut vegetation reflects light very differently, causing a sharp drop in greenness.",
    limitation:
      judgedCount < 2
        ? "Fewer than 2 clear comparable satellite views were available by this date, so optical persistence cannot be confirmed yet."
        : "Optical greenness alone cannot tell whether vegetation removal was legally permitted, nor can it always distinguish lush green crops from forest.",
    observedWhen: optObservedWhen,
    source: "Copernicus Sentinel-2 satellite imagery",
    measurements: [
      { label: "Dated alert outline area", value: `${datedOutlineHa.toFixed(2)} ha` },
      { label: "Original alert cluster area (full archive)", value: `${caseData.area_ha.toFixed(2)} ha` },
      { label: "Forested area before alert", value: `${step.forest_ha.toFixed(2)} ha` },
      { label: "Detected loss inside outline", value: step.lost_ha !== null ? `${step.lost_ha.toFixed(2)} ha` : "—" },
      { label: "Clear comparable views (>=70% clear, >=5 twins)", value: `${judgedCount} of ${opticalUpToDate.length} passes` },
      { label: "Latest valid comparison NDVI change", value: latestJudged?.change !== undefined ? latestJudged.change.toFixed(3) : "—" },
      { label: "Difference vs. comparison forests (NDVI gap)", value: latestJudged?.gap !== undefined ? latestJudged.gap.toFixed(3) : "—" },
      { label: "Statistical Z-score (NDVI / NBR)", value: latestJudged?.z !== undefined && latestJudged?.nbr_z !== undefined ? `${latestJudged.z.toFixed(1)} / ${latestJudged.nbr_z.toFixed(1)}` : "—" },
    ],
  });

  // 2. Nearby forest comparison / seasonal drying
  const seas = checks.season;
  const seasonGroup =
    seas.status === "local_change"
      ? "supporting"
      : seas.status === "shared_change" || seas.status === "no_change"
      ? "alternatives"
      : "inconclusive";
  items.push({
    id: "season",
    group: seasonGroup,
    question: "Could dry-season weather explain this change?",
    answerHeadline:
      seas.status === "local_change"
        ? "Unlikely — nearby similar forests stayed much greener"
        : seas.status === "shared_change"
        ? "Yes — similar nearby forests browned at the same rate"
        : seas.status === "no_change"
        ? "Neither this area nor nearby forests browned"
        : "Cannot tell yet — waiting for enough clear comparison areas",
    statusLabel:
      seas.status === "local_change"
        ? "Supports local loss"
        : seas.status === "shared_change"
        ? "Likely seasonal effect"
        : seas.status === "no_change"
        ? "Canopy stable"
        : "Inconclusive",
    verdict:
      seas.status === "local_change"
        ? "supports_loss"
        : seas.status === "shared_change" || seas.status === "no_change"
        ? "alternative"
        : "inconclusive",
    explanation:
      seas.status === "local_change"
        ? `Greenness here fell sharply while ${step.twins_used} cloud-free comparison forests nearby stayed close to their normal seasonal level.`
        : seas.status === "shared_change"
        ? `Undisturbed comparison forests within 5 km showed almost the exact same dry-season dip on the same dates, making regional weather a strong explanation.`
        : seas.status === "no_change"
        ? `Both this alert and its nearby comparison forests remained green on clear dates.`
        : `At least 5 cloud-free matched forest areas are needed on the same date to check whether the change is local or seasonal.`,
    whyItMatters:
      "During the August–September dry season in Madre de Dios, some forest types naturally look drier. Comparing against matched forests on the same day filters out regional weather.",
    limitation:
      caseData.season_prior_ndvi !== null && caseData.season_prior_ndvi < -0.05
        ? "Historical 2024 images show this forest also experienced noticeable dry-season browning the previous year."
        : "Comparison forests strengthen interpretation but cannot prove deforestation on their own.",
    observedWhen: latestJudged
      ? `Compared on ${formatHumanDate(latestJudged.date)} (${step.twins_used} of ${totalMatched} matched areas cloud-free)`
      : `${totalMatched} comparison forests matched for this outline`,
    source: "TwinCheck Nearby Forest Comparison (2024 & 2025 Sentinel-2)",
    measurements: [
      { label: "Matched comparison forests (dated outline)", value: `${totalMatched} (minimum 5 required)` },
      { label: "Cloud-free comparison forests on latest comparison", value: `${step.twins_used}` },
      { label: "Alert area NDVI change", value: seas.change !== null ? seas.change.toFixed(3) : "—" },
      { label: "Comparison forests median NDVI change", value: seas.twin_change !== null ? seas.twin_change.toFixed(3) : "—" },
      { label: "Previous year (2024) dry-season NDVI shift", value: caseData.season_prior_ndvi !== null ? caseData.season_prior_ndvi.toFixed(3) : "—" },
    ],
  });

  // 3. Cloud-penetrating radar
  const rStatus = checks.radar.status;
  const rTracks = checks.radar.tracks;
  const supportingTracks = rTracks.filter(
    (t) =>
      t.supports_loss === true ||
      (typeof t.gap_db === "number" && t.gap_db <= -1.2 && (t.z ?? 0) <= -3)
  );
  const latestRadar =
    (rStatus === "supports_loss"
      ? checks.radar.latest_supporting_date ??
        supportingTracks
          .map((t) => t.last_date)
          .filter((d): d is string => Boolean(d))
          .sort()
          .pop()
      : checks.radar.latest_usable_date ??
        rTracks
          .filter((t) => typeof t.gap_db === "number")
          .map((t) => t.last_date)
          .filter((d): d is string => Boolean(d))
          .sort()
          .pop()) ??
    rTracks
      .map((t) => t.last_date)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();
  items.push({
    id: "radar",
    group: rStatus === "supports_loss" ? "supporting" : "inconclusive",
    question: "Does cloud-penetrating radar show a canopy change?",
    answerHeadline:
      rStatus === "supports_loss"
        ? `Yes — radar detected structural canopy change (${supportingTracks.length} of ${rTracks.length} satellite tracks)`
        : rStatus === "no_change"
        ? "No strong radar drop detected (does not rule out clearing)"
        : "Not enough radar passes available by this date",
    statusLabel:
      rStatus === "supports_loss"
        ? "Supports forest loss"
        : rStatus === "no_change"
        ? "No radar drop seen"
        : "Not enough passes",
    verdict: rStatus === "supports_loss" ? "supports_loss" : "inconclusive",
    explanation:
      rStatus === "supports_loss"
        ? `Sentinel-1 radar sees through clouds and measures the physical structure of tall trees. Radar reflection dropped noticeably here compared with nearby forests on the same satellite track.`
        : rStatus === "no_change"
        ? `Available radar passes did not cross the loss threshold relative to nearby forests. Important: radar can miss small or partial clearings, so no radar drop does NOT prove forest is intact.`
        : `TwinCheck requires at least 5 pre-alert and 3 post-alert radar passes produced by ${asOfHuman} on the same satellite track before drawing a radar conclusion.`,
    whyItMatters:
      "Because radar penetrates clouds, it provides an independent check of whether physical tree canopy disappeared—not just a surface color change.",
    limitation:
      "Each satellite orbit track is evaluated separately because viewing angle changes radar brightness. Steep slopes can also distort radar readings.",
    observedWhen: latestRadar
      ? rStatus === "supports_loss"
        ? `Latest confirming radar pass: ${formatHumanDate(latestRadar)}`
        : `Latest radar pass through ${asOfHuman}: ${formatHumanDate(latestRadar)}`
      : `No post-alert radar passes ready by ${asOfHuman}`,
    source: "NASA OPERA Sentinel-1 Radar (30 m resolution, VH polarization)",
    measurements: rTracks.length
      ? rTracks.map((t) => ({
          label: `Orbit track T${t.track} (${t.before} before / ${t.total_after ?? t.after} after; rolling ${t.after}-pass window)`,
          value:
            t.gap_db !== undefined
              ? `${t.gap_db >= 0 ? "+" : ""}${t.gap_db.toFixed(2)} dB vs. twins (z = ${t.z?.toFixed(1)})${t.supports_loss ? " · supports loss" : ""}`
              : `Not ready (latest pass: ${t.last_date ?? "none"})`,
        }))
      : [{ label: "Satellite radar tracks", value: "None eligible for this location" }],
  });

  // 4. Clouds and image quality
  const cl = checks.cloud;
  const alertDayCloudy = cl.alert_day_clear !== null && cl.alert_day_clear < 0.3;
  items.push({
    id: "cloud",
    group: cl.status === "no_view" ? "inconclusive" : alertDayCloudy ? "alternatives" : "context",
    question: "Could clouds or shadows explain the alert?",
    answerHeadline:
      cl.status === "no_view"
        ? "Clouds have blocked every satellite view so far"
        : alertDayCloudy
        ? `Clouds covered the area on the alert date, but ${cl.clear_views} clear view${cl.clear_views === 1 ? "" : "s"} arrived later`
        : `${cl.clear_views} of ${cl.images} satellite passes after the alert were clear`,
    statusLabel:
      cl.status === "no_view"
        ? "Blocked by clouds"
        : alertDayCloudy
        ? "Cloudy on alert day"
        : "Clear imagery available",
    verdict: cl.status === "no_view" ? "inconclusive" : alertDayCloudy ? "alternative" : "context",
    explanation:
      cl.status === "no_view"
        ? `No satellite pass after the alert was clear enough to inspect the ground by ${asOfHuman}. Wait for a clear image rather than guessing.`
        : alertDayCloudy
        ? `On the alert date itself, the area was ${Math.round((cl.alert_day_clear ?? 0) * 100)}% clear — a common cause of false optical alerts. Check the later clear images above to see whether the trees are still standing.`
        : `${cl.clear_views} post-alert images were at least 70% cloud-free over the marked area, allowing reliable visual and numeric inspection.`,
    whyItMatters:
      "Thick clouds and dark cloud shadows frequently trick automated satellite alert systems into reporting forest loss where trees are untouched.",
    limitation: "Cloudy pixels are excluded from calculations and are never treated as evidence of clearing or intact forest.",
    observedWhen: cl.last_clear
      ? `Most recent clear image: ${formatHumanDate(cl.last_clear)}`
      : `No clear post-alert image by ${asOfHuman}`,
    source: "Automated cloud and shadow detection (OmniCloudMask on Sentinel-2)",
    measurements: [
      { label: "Clear post-alert images (>=70% unobstructed)", value: `${cl.clear_views} of ${cl.images}` },
      { label: "Visibility on exact alert date", value: cl.alert_day_clear !== null ? `${Math.round(cl.alert_day_clear * 100)}% clear` : "No satellite overpass that day" },
      { label: "Most recent clear date", value: cl.last_clear ? formatHumanDate(cl.last_clear) : "None yet" },
    ],
  });

  // 5. Prior forest cover (was there forest here before?) — uses datedOutlineHa so % and ha always agree!
  const rv = checks.river;
  const forestSharePct = Math.round(rv.forest_share * 100);
  items.push({
    id: "history",
    group: rv.status === "not_forest_before" ? "alternatives" : rv.status === "unknown" ? "inconclusive" : "context",
    question: "Was there established forest here before the alert?",
    answerHeadline:
      rv.status === "not_forest_before"
        ? `Mostly no — only ${forestSharePct}% was dense forest beforehand`
        : rv.status === "part_forest"
        ? `Partially — ${forestSharePct}% (${step.forest_ha.toFixed(2)} ha) was dense forest beforehand`
        : rv.status === "forest_before"
        ? `Yes — ${forestSharePct}% (${step.forest_ha.toFixed(2)} ha) was dense forest beforehand`
        : "Unknown — pre-alert images were too cloudy",
    statusLabel:
      rv.status === "not_forest_before"
        ? "Not forest beforehand"
        : rv.status === "unknown"
        ? "Baseline unclear"
        : "Forest confirmed before",
    verdict:
      rv.status === "not_forest_before"
        ? "alternative"
        : rv.status === "unknown"
        ? "inconclusive"
        : "context",
    explanation:
      rv.status === "not_forest_before"
        ? `Before the alert, less than 30% of the marked outline (${step.forest_ha.toFixed(2)} ha of ${datedOutlineHa.toFixed(2)} ha) had dense tree cover. Alerts over already-open clearings, roads, or river sandbars are not new forest loss.`
        : `Satellite baseline imagery taken before ${formatHumanDate(caseData.first_date)} shows ${step.forest_ha.toFixed(2)} hectares of dense green vegetation out of the ${datedOutlineHa.toFixed(2)}-hectare dated alert outline (${forestSharePct}%).`,
    whyItMatters:
      "Checking what stood on the ground before the alert prevents false alarms on bare riverbanks, existing farms, or old clearings.",
    limitation:
      "Note from validation testing: lush green crops can occasionally look as green as forest beforehand — check the satellite image texture for straight farm edges before escalating.",
    observedWhen: `Pre-alert satellite baseline (before ${formatHumanDate(caseData.first_date)}) & historical tree cover`,
    source: "Sentinel-2 pre-alert imagery & Hansen Global Forest Change (2000–2024)",
    measurements: [
      { label: "Pre-alert dense forest share (dated outline)", value: `${forestSharePct}% (${step.forest_ha.toFixed(2)} ha of ${datedOutlineHa.toFixed(2)} ha)` },
      { label: "Original alert cluster area (full archive)", value: `${caseData.area_ha.toFixed(2)} ha` },
      { label: "Year-2000 tree canopy cover", value: caseData.treecover_2000_pct !== null ? `${caseData.treecover_2000_pct}%` : "—" },
      { label: "Mapped prior tree loss (2001–2024)", value: `${(caseData.prior_loss_share * 100).toFixed(1)}%` },
    ],
  });

  // 6. River or flooding
  const nearWater = rv.past_water_share >= 0.1 || (rv.water_m !== null && rv.water_m < 80);
  items.push({
    id: "river",
    group: nearWater ? "alternatives" : "context",
    question: "Could a river, sandbar, or flooding explain this?",
    answerHeadline:
      rv.past_water_share >= 0.2
        ? `Possible — ${Math.round(rv.past_water_share * 100)}% of this outline has a history of surface water`
        : nearWater
        ? `Located right beside a mapped waterway (${rv.water_m} m away) — inspect carefully`
        : `Unlikely — nearest mapped river is ${rv.water_m !== null ? `${rv.water_m.toLocaleString()} m` : "far"} away`,
    statusLabel: nearWater ? "Near river / water" : "Away from rivers",
    verdict: nearWater ? "alternative" : "context",
    explanation:
      nearWater
        ? `Meandering rivers in Madre de Dios regularly expose pale sandbars during the dry season. Compare the Before and After images closely to tell river sediment apart from riverside forest clearing.`
        : `This alert sits well away from mapped river channels, with ${Math.round(rv.past_water_share * 100)}% historical surface-water overlap.`,
    whyItMatters:
      "Seasonal drops in river water expose bright sand and mud that automated alert systems often mistake for newly cleared land.",
    limitation: "Some real forest clearings (such as riverside farming or gold mining) also occur next to rivers—proximity to water alone does not rule out clearing.",
    observedWhen: "Historical water record (1984–2021) & OpenStreetMap waterways",
    source: "JRC Global Surface Water & OpenStreetMap",
    measurements: [
      { label: "Distance to nearest mapped waterway", value: rv.water_m !== null ? `${rv.water_m.toLocaleString()} m` : "—" },
      { label: "Area with historical surface water", value: `${Math.round(rv.past_water_share * 100)}%` },
    ],
  });

  // 7. Nearby fire activity
  const fire = checks.fire;
  const firesUpToDate = caseData.fire_points.filter((f) => f.date <= step.as_of);
  items.push({
    id: "fire",
    group: fire.status === "nearby" ? "alternatives" : "context",
    question: "Was there a fire detected nearby?",
    answerHeadline:
      fire.status === "nearby"
        ? `Yes — ${fire.count} thermal hotspot${fire.count === 1 ? "" : "s"} recorded within 750 m`
        : "No satellite fire hotspots detected within 750 m",
    statusLabel: fire.status === "nearby" ? "Fire context nearby" : "No nearby fire seen",
    verdict: fire.status === "nearby" ? "alternative" : "context",
    explanation:
      fire.status === "nearby"
        ? `NASA fire satellites recorded ${fire.count} hotspot${fire.count === 1 ? "" : "s"} between ${formatHumanDate(fire.first)} and ${formatHumanDate(fire.last)}. Important: in the Amazon, cut forest is often burned weeks after felling, so fire never automatically justifies dismissing an alert.`
        : `No medium- or high-confidence fire hotspots were recorded within 750 m of this alert through ${asOfHuman}.`,
    whyItMatters:
      "Knowing whether fire happened before, during, or after vegetation loss helps distinguish accidental wildfire from trees that were felled first and burned later.",
    limitation: "Fire satellites have wide pixels (375 m–1 km), so nearby hotspots may come from neighboring fields, and small fires under clouds can go undetected.",
    observedWhen: fire.last
      ? `Latest hotspot by ${asOfHuman}: ${formatHumanDate(fire.last)}`
      : `Checked from 14 days pre-alert through ${asOfHuman}`,
    source: "NASA FIRMS thermal hotspots (VIIRS & MODIS)",
    measurements: [
      { label: "Hotspots within 750 m", value: String(fire.count) },
      { label: "Hotspots within 2.5 km", value: String(firesUpToDate.length) },
      { label: "Timing relative to first optical loss", value: fire.timing ? fire.timing.replaceAll("_", " ") : "Not applicable" },
    ],
  });

  // 8. Nearby clearing beside the outline
  const nb = checks.nearby;
  if (nb.status === "loss_beside_alert" && nb.lost_ha !== null) {
    items.push({
      id: "nearby",
      group: "supporting",
      question: "Is there additional vegetation loss right beside this alert?",
      answerHeadline: `Yes — about ${nb.lost_ha.toFixed(2)} ha of change detected within 100 m outside the outline`,
      statusLabel: "Nearby change detected",
      verdict: "supports_loss",
      explanation: `An additional ${nb.lost_ha.toFixed(2)} hectares of forest loss were detected in the 100-meter band immediately surrounding the alert outline. This is kept strictly separate from the ${step.lost_ha?.toFixed(2) ?? "0.00"} hectares inside the outline.`,
      whyItMatters:
        "Satellite alert outlines sometimes only clip the edge of a larger clearing. Checking the surrounding 100 m helps reviewers see the full footprint without double-counting.",
      limitation: "Nearby loss is contextual and is never added to the inside-outline measurement.",
      observedWhen: latestJudged ? `Latest valid comparison: ${formatHumanDate(latestJudged.date)}` : asOfHuman,
      source: "TwinCheck 100 m surrounding forest analysis",
      measurements: [
        { label: "Loss inside marked outline", value: step.lost_ha !== null ? `${step.lost_ha.toFixed(2)} ha` : "—" },
        { label: "Additional loss within 100 m outside", value: `${nb.lost_ha.toFixed(2)} ha` },
      ],
    });
  }

  // 9. Protected area & terrain context
  const inPark = caseData.protected.length > 0;
  items.push({
    id: "location",
    group: "context",
    question: "Is this alert inside a protected area or steep terrain?",
    answerHeadline: inPark
      ? `Inside ${formatPlaceName(caseData.protected, null)} (${caseData.terrain.elev_m} m elevation, ${caseData.terrain.slope_deg}° slope)`
      : `Outside mapped protected areas (${caseData.terrain.elev_m} m elevation, ${caseData.terrain.slope_deg}° slope)`,
    statusLabel: inPark ? "Protected area" : "Outside reserves",
    verdict: "context",
    explanation: inPark
      ? `This alert falls inside ${caseData.protected.join(", ")}. Nearest mapped road is ${caseData.road_m !== null ? `${caseData.road_m.toLocaleString()} m` : "unknown"} away.`
      : `This alert lies outside mapped protected-area boundaries in Madre de Dios, about ${caseData.road_m !== null ? `${caseData.road_m.toLocaleString()} m` : "unknown"} from the nearest mapped road.${
          caseData.terrain.slope_deg >= 20
            ? ` Terrain is steep (${caseData.terrain.slope_deg}°), which can cause radar artifacts or hill shadows.`
            : ""
        }`,
    whyItMatters:
      "Protected-area overlap helps conservation teams prioritize limited field resources, while steep terrain warns reviewers about possible mountain shadow or radar distortion.",
    limitation: "Even inside or outside a reserve, satellite imagery alone cannot determine legal authorisation.",
    observedWhen: "Mapped reserve boundaries, terrain elevation, and road network",
    source: "OpenStreetMap boundaries & roads; Copernicus DEM GLO-30",
    measurements: [
      { label: "Protected areas", value: inPark ? caseData.protected.join(", ") : "None mapped" },
      { label: "Elevation / Terrain slope", value: `${caseData.terrain.elev_m} m / ${caseData.terrain.slope_deg}°` },
      { label: "Distance to nearest mapped road", value: caseData.road_m !== null ? `${caseData.road_m.toLocaleString()} m` : "—" },
      { label: "Coordinates (latitude, longitude)", value: `${caseData.lat.toFixed(5)}, ${caseData.lon.toFixed(5)}` },
    ],
  });

  return items;
}

/** Human-readable evidence citation checkboxes for the Decision form (replacing raw keys). */
export function buildReadableEvidenceCitations(
  caseData: CaseDetail,
  step: TimelineStep
): Array<{ id: string; label: string; recommended: boolean }> {
  const citations: Array<{ id: string; label: string; recommended: boolean }> = [];
  const lastClear = step.checks.cloud.last_clear;

  if (lastClear) {
    citations.push({
      id: `optical:${lastClear}`,
      label: `Clear satellite image from ${formatHumanDate(lastClear)}`,
      recommended: true,
    });
  } else {
    citations.push({
      id: `clouds:no_clear_by_${step.as_of}`,
      label: `No clear satellite images available through ${formatHumanDate(step.as_of)}`,
      recommended: true,
    });
  }

  const totalMatched = step.twins_total ?? caseData.twins.length;
  if (totalMatched >= 5) {
    citations.push({
      id: `twins:${totalMatched}_matched`,
      label: `${totalMatched} similar nearby forest areas used for comparison`,
      recommended: true,
    });
  } else {
    citations.push({
      id: `twins:${totalMatched}_insufficient`,
      label: `Too few comparable nearby forests (${totalMatched} of 5 minimum)`,
      recommended: true,
    });
  }

  if (step.checks.radar.status === "supports_loss") {
    citations.push({
      id: "radar:supports_loss",
      label: "Cloud-penetrating radar also suggests canopy loss",
      recommended: true,
    });
  } else if (step.checks.radar.status === "no_change") {
    citations.push({
      id: "radar:no_change",
      label: "Radar did not show a strong canopy drop",
      recommended: false,
    });
  } else {
    citations.push({
      id: "radar:not_enough",
      label: "Not enough radar passes available yet",
      recommended: false,
    });
  }

  if (step.checks.season.status === "shared_change") {
    citations.push({
      id: "season:shared_change",
      label: "Nearby forests browned at a similar seasonal rate",
      recommended: true,
    });
  }

  if (step.checks.river.status === "not_forest_before") {
    citations.push({
      id: "river:not_forest_before",
      label: "Area was not established forest before the alert",
      recommended: true,
    });
  }

  if (step.checks.cloud.alert_day_clear !== null && step.checks.cloud.alert_day_clear < 0.3) {
    citations.push({
      id: `clouds:alert_day_obscured`,
      label: "Clouds covered the area on the alert date",
      recommended: true,
    });
  }

  if (step.checks.nearby.status === "loss_beside_alert" && step.checks.nearby.lost_ha) {
    citations.push({
      id: "nearby:loss_beside_alert",
      label: `Additional vegetation change (${step.checks.nearby.lost_ha.toFixed(2)} ha) beside the outline`,
      recommended: step.reading === "loss_supported",
    });
  }

  if (step.checks.fire.status === "nearby") {
    citations.push({
      id: "fire:nearby",
      label: `Nearby fire hotspots recorded (${step.checks.fire.count} within 750 m)`,
      recommended: false,
    });
  }

  return citations;
}

/** Converts any stored raw evidence ref string into a readable label in Review History. */
export function formatStoredEvidenceRef(ref: string): string {
  if (ref.startsWith("optical:")) return `Optical imagery (${formatHumanDate(ref.slice(8), "short")})`;
  if (ref.startsWith("imagery:")) return `Satellite image (${formatHumanDate(ref.slice(8), "short")})`;
  if (ref === "radar:supports_loss") return "Radar supports canopy loss";
  if (ref === "radar:no_change") return "No strong radar drop";
  if (ref === "radar:not_enough") return "Radar passes pending";
  if (ref.startsWith("twins:") && ref.includes("_matched")) {
    const n = ref.replace("twins:", "").replace("_matched", "");
    return `${n} nearby forest areas compared`;
  }
  if (ref.startsWith("twins:") && ref.includes("insufficient")) return "Fewer than 5 comparison forests";
  if (ref === "season:shared_change") return "Nearby forests changed seasonally";
  if (ref === "season:local_change") return "Change was local vs. nearby forests";
  if (ref === "river:not_forest_before") return "Not established forest before alert";
  if (ref === "river:forest_before") return "Confirmed forest before alert";
  if (ref === "clouds:alert_day_obscured") return "Cloudy on alert date";
  if (ref.startsWith("clouds:")) return "Cloud visibility checked";
  if (ref === "nearby:loss_beside_alert") return "Additional change beside outline";
  if (ref === "fire:nearby") return "Nearby fire hotspots noted";
  if (ref === "fire:none_seen") return "No nearby fire hotspots";
  if (ref.startsWith("radar_pass:")) return `Radar pass (${formatHumanDate(ref.slice(11), "short")})`;
  if (ref.startsWith("annotation_sha256:")) return "Map note integrity commitment";
  if (ref.startsWith("watchdog_rule:")) return "Watchdog rule evaluation";
  return ref;
}

/** Checks if a reviewer's chosen decision conflicts with strong automated evidence (respectful notice, never blocks). */
export function checkDecisionDiscrepancy(
  action: DecisionAction,
  reading: EngineReading
): string | null {
  if (action === "dismiss" && reading === "loss_supported") {
    return "Note: Available satellite evidence currently suggests forest loss here. You can still dismiss this alert if you see a valid reason (such as a crop harvest or image artifact)—please explain what you observed below.";
  }
  if (action === "escalate" && (reading === "no_loss_seen" || reading === "not_forest_before" || reading === "shared_change")) {
    return "Note: Automated satellite checks did not find strong evidence of new forest clearing here. You can still flag this alert for investigation—please describe what caught your attention below.";
  }
  return null;
}
