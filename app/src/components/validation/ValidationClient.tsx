"use client";

import { useMemo, useState } from "react";
import { WorkspaceLink } from "@/components/ui/WorkspaceLink";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FlaskConical,
  HelpCircle,
  Info,
  ShieldCheck,
  Table2,
} from "lucide-react";

interface MethodScore {
  n: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  wait_loss: number;
  wait_other: number;
  coverage: number;
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  caught: number | null;
  correct: number | null;
}

export interface ValidationData {
  generated_at: string;
  historical_alerts: {
    region: string;
    window: [string, string];
    snapshot_as_seen: string;
    snapshot_current: string;
    total_clusters: number;
    withdrawn_rate_low_conf: number;
    withdrawn_rate_high_conf: number;
    clusters_mostly_withdrawn: number;
    withdrawn_audit_counts: Record<string, number>;
    audit_caveat: string;
  };
  phase2_heldout: {
    windows: number;
    controls_total: number;
    controls_flagged: number;
    controls_flag_rate: number;
    table: Array<{
      sample: string;
      when: string;
      total: number;
      loss_supported: number;
      possible_loss: number;
      no_loss_seen: number;
      shared_change: number;
      not_forest_before: number;
      not_enough_evidence: number;
    }>;
    flagged_details: Array<{
      area: string;
      size_ha: number;
      reading: string;
      optical_flags: number;
      judged: number;
      radar: Array<{ track: string; gap_db: number; z: number }>;
    }>;
  };
  phase3_agreement: {
    total_cases: number;
    real_alerts: number;
    hidden_controls: number;
    reviewers: number;
    total_assessments: number;
    overall_exact_agreement: number;
    real_alerts_exact_agreement: number;
    real_alerts_definite_agreement: number;
    controls_agreement: number;
    cohens_kappa_all: number;
    cohens_kappa_real: number;
    by_confidence: Array<{ group: string; exact: number; definite: number; total: number }>;
    confusion_matrix: { labels: string[]; rows: number[][] };
    followup_note: string;
  };
  phase3_scores: {
    blind: Record<string, Record<"basic" | "twins" | "full", MethodScore>>;
    expanded: Record<string, Record<"basic" | "twins" | "full", MethodScore>>;
    control: Record<"basic" | "twins" | "full", MethodScore>;
  };
  phase3_common_subset_blind: {
    n: number;
    methods: Array<{
      id: string;
      name: string;
      hits: number;
      fp: number;
      tn: number;
      fn: number;
      accuracy: number;
      precision: number;
      recall: number;
      f1: number;
    }>;
  };
  phase3_common_subset_expanded: {
    n: number;
    methods: Array<{
      id: string;
      name: string;
      hits: number;
      fp: number;
      tn: number;
      fn: number;
      accuracy: number;
      precision: number;
      recall: number;
      f1: number;
    }>;
  };
  phase3_detection_time: {
    blind_common_n: number;
    blind: Array<{
      id: string;
      name: string;
      detected: number;
      total: number;
      median_days_all: number;
      median_days_common: number;
      reversals: number;
    }>;
    expanded_common_n: number;
    expanded: Array<{
      id: string;
      name: string;
      detected: number;
      total: number;
      median_days_all: number;
      median_days_common: number;
      reversals: number;
    }>;
  };
  subtraction_ablation: {
    note: string;
    matched_without_subtraction: { hits: number; fp: number; tn: number; fn: number; wait: number; f1: number };
    spatial_twins_with_subtraction: { hits: number; fp: number; tn: number; fn: number; wait: number; f1: number };
  };
  notable_validation_cases: Array<{
    id: string;
    status: string;
    category: string;
    summary: string;
    outcome: string;
  }>;
  limitations: string[];
  ledger: Array<{
    case: string;
    sample: string;
    reference: string;
    basic: string;
    twins: string;
    full_reading: string;
    days: string;
  }>;
}

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;

const GLOSSARY = [
  {
    term: "Precision",
    meaning:
      "When TwinCheck flags a forest clearing, how often did human reviewers agree it was real? Higher precision means fewer false alarms.",
  },
  {
    term: "Recall",
    meaning:
      "Out of all real clearings that reviewers agreed on (and that the method decided), how many did TwinCheck catch? Higher recall means fewer missed clearings.",
  },
  {
    term: "F1 score",
    meaning:
      "A combined balance of precision and recall on decided cases (not the same as overall accuracy, because held/waiting cases are counted separately).",
  },
  {
    term: "Coverage",
    meaning:
      "The share of alerts where a method gave a yes-or-no answer instead of saying 'More evidence needed'. TwinCheck intentionally holds uncertain cases.",
  },
  {
    term: "False positive (false alarm)",
    meaning:
      "Flagging an area as forest loss when human reviewers saw intact forest or non-forest land.",
  },
  {
    term: "False negative (missed clearing)",
    meaning:
      "Concluding there was no loss when human reviewers saw genuine tree clearing inside the outline.",
  },
  {
    term: "Reviewer agreement & Cohen's Kappa",
    meaning:
      "Two people independently reviewed all 80 test areas. Agreement (81.25%) measures how often they gave the same answer; Cohen's Kappa (0.691) adjusts for agreement by chance (0.61–0.80 is substantial agreement).",
  },
];

export interface WatchdogEvalSummary {
  total_hypothetical_dismissals: number;
  total_reopened: number;
  potentially_incorrect_dismissals_recovered: number;
  total_loss_supported_cases: number;
  unchanged_or_nonloss_unnecessarily_reopened: number;
  cases_remaining_inconclusive: number;
  missed_questionable_dismissals: number;
  cloudy_only_reopens: number;
  duplicate_reopen_rate: number;
  median_days_decision_to_reopen: number | null;
  median_days_contradictory_evidence_to_reopen: number | null;
}

export interface WatchdogEvalData {
  rule_version: string;
  methodology: {
    type: string;
    baseline_selection: string;
    limitations: string[];
  };
  dismissal_summary_all_29: WatchdogEvalSummary;
  dismissal_summary_demo_10: WatchdogEvalSummary;
  dismissal_summary_backup_19: WatchdogEvalSummary;
  hold_summary_all: {
    total_hypothetical_holds: number;
    holds_returned_for_new_evidence: number;
    holds_remaining_inconclusive: number;
    cloudy_only_reopens: number;
    median_days_hold_to_wakeup: number | null;
  };
}

export function ValidationClient({
  data,
  watchdogEval,
}: {
  data: ValidationData;
  watchdogEval?: WatchdogEvalData | null;
}) {
  const [evalSet, setEvalSet] = useState<"blind" | "expanded">("blind");
  const [showChartTable, setShowChartTable] = useState(false);
  const [showGlossary, setShowGlossary] = useState(false);
  const [showResearchSection, setShowResearchSection] = useState(false);
  const [ledgerFilter, setLedgerFilter] = useState<string>("all");

  const activeEnd = data.phase3_scores[evalSet].end!;
  const activeCommon =
    evalSet === "blind"
      ? data.phase3_common_subset_blind
      : data.phase3_common_subset_expanded;
  const activeDelay =
    evalSet === "blind"
      ? data.phase3_detection_time.blind
      : data.phase3_detection_time.expanded;
  const delayCommonN =
    evalSet === "blind"
      ? data.phase3_detection_time.blind_common_n
      : data.phase3_detection_time.expanded_common_n;

  const metricChartData = useMemo(
    () => [
      {
        metric: "Decided accuracy",
        "Simple greenness": Number(((activeEnd.basic.accuracy ?? 0) * 100).toFixed(1)),
        "Nearby comparison": Number(((activeEnd.twins.accuracy ?? 0) * 100).toFixed(1)),
        "Full TwinCheck": Number(((activeEnd.full.accuracy ?? 0) * 100).toFixed(1)),
      },
      {
        metric: "Precision",
        "Simple greenness": Number(((activeEnd.basic.precision ?? 0) * 100).toFixed(1)),
        "Nearby comparison": Number(((activeEnd.twins.precision ?? 0) * 100).toFixed(1)),
        "Full TwinCheck": Number(((activeEnd.full.precision ?? 0) * 100).toFixed(1)),
      },
      {
        metric: "Recall",
        "Simple greenness": Number(((activeEnd.basic.recall ?? 0) * 100).toFixed(1)),
        "Nearby comparison": Number(((activeEnd.twins.recall ?? 0) * 100).toFixed(1)),
        "Full TwinCheck": Number(((activeEnd.full.recall ?? 0) * 100).toFixed(1)),
      },
      {
        metric: "F1 balance",
        "Simple greenness": Number(((activeEnd.basic.f1 ?? 0) * 100).toFixed(1)),
        "Nearby comparison": Number(((activeEnd.twins.f1 ?? 0) * 100).toFixed(1)),
        "Full TwinCheck": Number(((activeEnd.full.f1 ?? 0) * 100).toFixed(1)),
      },
      {
        metric: "Share decided",
        "Simple greenness": Number((activeEnd.basic.coverage * 100).toFixed(1)),
        "Nearby comparison": Number((activeEnd.twins.coverage * 100).toFixed(1)),
        "Full TwinCheck": Number((activeEnd.full.coverage * 100).toFixed(1)),
      },
    ],
    [activeEnd]
  );

  const filteredLedger = useMemo(() => {
    if (ledgerFilter === "all") return data.ledger;
    return data.ledger.filter((r) => r.sample === ledgerFilter);
  }, [data.ledger, ledgerFilter]);

  return (
    <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Opening Question & Plain-English Summary */}
      <header className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 sm:p-7 space-y-4">
        <WorkspaceLink
          href="/"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--brand-forest)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to forest alerts</span>
        </WorkspaceLink>

        <div className="space-y-2 max-w-3xl">
          <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[var(--ink-primary)] leading-tight">
            How well does TwinCheck work?
          </h1>
          <p className="text-[15.5px] text-[var(--ink-secondary)] leading-relaxed">
            Before building this workspace, we tested TwinCheck on{" "}
            <strong>80 separate areas in Madre de Dios, Peru</strong> (70 real satellite alerts and
            10 hidden undisturbed-forest checks). Two people reviewed every satellite image pack
            independently without seeing TwinCheck&apos;s conclusions. All 80 test areas are kept
            completely separate from the 29 alerts in your review queue.
          </p>
        </div>

        {/* Plain-English 3-Point Takeaway */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="bg-[var(--bg-sage)] border border-[#c6ded1] rounded-xl p-4 space-y-1.5">
            <div className="text-[13px] font-semibold text-[var(--brand-forest)]">
              Where TwinCheck performed better
            </div>
            <p className="text-[14px] text-[var(--ink-primary)] leading-relaxed">
              On the 54 real alerts where both reviewers independently agreed, TwinCheck caught{" "}
              <strong>27 of 30 forest clearings</strong> with <strong>4 false alarms</strong> and
              only <strong>2 missed clearings</strong> (decided accuracy <strong>87.0%</strong>, F1
              balance <strong>90.0%</strong> vs. <strong>82.0%</strong> for a simple greenness
              check).
            </p>
          </div>

          <div className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl p-4 space-y-1.5">
            <div className="text-[13px] font-semibold text-[var(--status-warning)]">
              The speed vs. certainty tradeoff
            </div>
            <p className="text-[14px] text-[var(--ink-primary)] leading-relaxed">
              TwinCheck is intentionally more cautious. It held{" "}
              <strong>8 uncertain alerts</strong> for human review instead of guessing (85.2%
              decided), and took a median of <strong>22 days</strong> after the alert to confirm
              clearing versus <strong>15 days</strong> for a simple greenness check—with{" "}
              <strong>0 reversals</strong>.
            </p>
          </div>

          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-1.5">
            <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
              Quiet-forest &amp; alert withdrawal checks
            </div>
            <p className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
              In a separate check of <strong>480 undisturbed forest patches</strong> across 24
              random areas, TwinCheck flagged only <strong>2 (0.42%)</strong>. Meanwhile,{" "}
              <strong>37.7%</strong> of low-confidence alert pixels in the archive were later
              withdrawn by the provider—including some real clearings.
            </p>
          </div>
        </div>
      </header>

      {/* Main Visual Comparison + Cohort Selector + Plain-English Glossary */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-[20px] font-semibold text-[var(--ink-primary)]">
              Comparing three ways to check an alert
            </h2>
            <p className="text-[14px] text-[var(--ink-secondary)]">
              We tested a simple before-and-after greenness rule, a nearby-forest comparison, and
              the full TwinCheck method on the exact same satellite images and dates.
            </p>
          </div>

          {/* Strict separation between Primary Blind Agreement (54) and Later Follow-up (64) */}
          <div className="flex flex-col items-start lg:items-end gap-1">
            <div className="inline-flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page)] p-1 text-[13px]">
              <button
                type="button"
                onClick={() => setEvalSet("blind")}
                className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                  evalSet === "blind"
                    ? "bg-[var(--brand-forest)] text-white"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Primary blind agreement (54 alerts)
              </button>
              <button
                type="button"
                onClick={() => setEvalSet("expanded")}
                className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                  evalSet === "expanded"
                    ? "bg-[var(--brand-forest)] text-white"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                + Later follow-up review (64 alerts)
              </button>
            </div>
            <span className="text-[12px] text-[var(--ink-muted)]">
              Primary blind answers are always kept separate from follow-up checks. 10 hidden
              controls and 6 unresolved alerts are reported separately.
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive Chart */}
          <div className="lg:col-span-7 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-3">
            <div
              className="h-[280px] w-full"
              role="img"
              aria-label="Bar chart comparing Simple greenness, Nearby comparison, and Full TwinCheck across accuracy, precision, recall, F1 score, and share of cases decided"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metricChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#dce1d9" />
                  <XAxis dataKey="metric" tick={{ fontSize: 12, fill: "#415149" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#607068" }} unit="%" />
                  <Tooltip formatter={(val: number) => `${val}%`} />
                  <Legend wrapperStyle={{ fontSize: "12.5px" }} />
                  <Bar dataKey="Simple greenness" fill="#98a2b3" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Nearby comparison" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Full TwinCheck" fill="#164433" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-[13px] text-[var(--ink-secondary)]">
              <strong>Important:</strong> Accuracy, precision, recall, and F1 are calculated only on
              alerts where each method gave a decision (not holding). On the exact same{" "}
              <strong>{activeCommon.n} alerts</strong> decided by all three methods, TwinCheck
              agreed with reviewers most often (
              {activeCommon.methods
                .map((m) => `${m.name}: ${(m.accuracy * 100).toFixed(1)}%`)
                .join(" · ")}
              ). An F1 score of {pct(activeEnd.full.f1)} is not {pct(activeEnd.full.f1)} overall
              accuracy.
            </p>
            <div className="pt-1 border-t border-[var(--border-soft)]">
              <button
                type="button"
                onClick={() => setShowChartTable((v) => !v)}
                aria-expanded={showChartTable}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--brand-forest)] hover:underline py-1"
              >
                <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showChartTable ? "Hide chart values table" : "View chart values as table"}</span>
              </button>
              {showChartTable && (
                <div className="mt-2 overflow-x-auto bg-white border border-[var(--border-soft)] rounded-lg p-2.5">
                  <table className="w-full text-[12.5px] border-collapse font-mono-tabular">
                    <caption className="sr-only">
                      Benchmark comparison metrics for Simple greenness, Nearby comparison, and Full TwinCheck
                    </caption>
                    <thead>
                      <tr className="border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)] font-sans">
                        <th className="py-1.5 pr-3">Metric</th>
                        <th className="py-1.5 px-2 text-right">Simple greenness</th>
                        <th className="py-1.5 px-2 text-right">Nearby comparison</th>
                        <th className="py-1.5 pl-2 text-right">Full TwinCheck</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-soft)]">
                      {metricChartData.map((row) => (
                        <tr key={row.metric}>
                          <td className="py-1.5 pr-3 font-sans text-[var(--ink-primary)]">
                            {row.metric}
                          </td>
                          <td className="py-1.5 px-2 text-right">{row["Simple greenness"]}%</td>
                          <td className="py-1.5 px-2 text-right">{row["Nearby comparison"]}%</td>
                          <td className="py-1.5 pl-2 text-right font-semibold text-[var(--brand-forest)]">
                            {row["Full TwinCheck"]}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Speed & Reversals + Key Numbers */}
          <div className="lg:col-span-5 space-y-3">
            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2.5">
              <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--brand-forest)]" />
                <span>How long confirmation took ({delayCommonN} common clearings)</span>
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {activeDelay.map((d) => (
                  <div
                    key={d.id}
                    className="bg-white border border-[var(--border-soft)] rounded-lg p-2.5 text-center"
                  >
                    <div className="text-[12px] text-[var(--ink-secondary)] font-medium">
                      {d.id === "basic"
                        ? "Simple"
                        : d.id === "twins"
                        ? "Comparison"
                        : "TwinCheck"}
                    </div>
                    <div className="text-[20px] font-semibold text-[var(--ink-primary)] mt-0.5">
                      {d.median_days_common}d
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {d.reversals} reversal{d.reversals === 1 ? "" : "s"}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[12.5px] text-[var(--ink-muted)]">
                Days counted from the alert date to first supported loss. Simple greenness reacted
                faster but later reversed 3 of its calls.
              </p>
            </div>

            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2">
              <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--brand-forest)]" />
                <span>Independent human reviewers &amp; hidden checks</span>
              </h3>
              <ul className="text-[13.5px] text-[var(--ink-secondary)] space-y-1.5">
                <li>
                  • Two reviewers gave the exact same label on{" "}
                  <strong>65 of 80 test areas (81.25%)</strong> (Cohen&apos;s Kappa{" "}
                  <strong>0.691</strong> overall; <strong>0.648</strong> on the 70 real alerts).
                </li>
                <li>
                  • Both reviewers and all three automated methods correctly marked all{" "}
                  <strong>10 hidden undisturbed-forest controls</strong> as no forest loss.
                </li>
                <li>
                  • <strong>6 alerts</strong> remained ambiguous between reviewers and were kept
                  unscored.
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setShowGlossary((v) => !v)}
              aria-expanded={showGlossary}
              className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-[var(--bg-sage)] border border-[#c6ded1] text-[14px] font-semibold text-[var(--brand-forest)]"
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="w-4 h-4" />
                <span>What do Precision, Recall, F1, Coverage &amp; Kappa mean?</span>
              </span>
              {showGlossary ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Plain-English Statistical Glossary */}
        {showGlossary && (
          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 text-[13.5px]">
            {GLOSSARY.map((g) => (
              <div key={g.term} className="bg-white border border-[var(--border-soft)] rounded-lg p-3">
                <div className="font-semibold text-[var(--ink-primary)]">{g.term}</div>
                <p className="text-[var(--ink-secondary)] mt-1 leading-relaxed">{g.meaning}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Where It Worked & Where It Struggled */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-[20px] font-semibold text-[var(--ink-primary)]">
            Real examples: where TwinCheck helped and where it struggled
          </h2>
          <p className="text-[14px] text-[var(--ink-secondary)]">
            These examples come from our separate 80-area validation test (kept distinct from your
            29 operational review alerts).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {data.notable_validation_cases.map((ex) => (
            <article
              key={ex.id}
              className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[14.5px] text-[var(--ink-primary)]">
                    {ex.category}
                  </span>
                  <span className="font-mono-tabular text-[12px] text-[var(--ink-muted)]">
                    {ex.id}
                  </span>
                </div>
                <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
                  {ex.summary}
                </p>
              </div>
              <div className="pt-2 border-t border-[var(--border-soft)] text-[12px] text-[var(--ink-muted)]">
                {ex.status} · <strong className="text-[var(--ink-primary)]">{ex.outcome}</strong>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Honest Limitations */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="text-[20px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-[var(--status-warning)]" aria-hidden="true" />
          <span>What these results do — and do not — prove</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[14px] text-[var(--ink-secondary)]">
          {data.limitations.map((lim, i) => (
            <div
              key={i}
              className="flex items-start gap-2.5 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5"
            >
              <CheckCircle2 className="w-4 h-4 text-[var(--brand-forest)] shrink-0 mt-0.5" />
              <span>{lim}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Progressive Disclosure: Full Scientific Methodology, Tables & 80-Case Ledger */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowResearchSection((v) => !v)}
          aria-expanded={showResearchSection}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--bg-page)] transition-colors"
        >
          <div className="flex items-center gap-3">
            <FlaskConical className="w-5 h-5 text-[var(--brand-forest)] shrink-0" />
            <div>
              <div className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Detailed scientific tables, ablation &amp; complete 80-case ledger
              </div>
              <div className="text-[13px] text-[var(--ink-muted)]">
                For researchers: full confusion counts, reviewer agreement matrix, quiet-forest
                control experiment (480 patches), and per-case outcomes.
              </div>
            </div>
          </div>
          {showResearchSection ? (
            <ChevronUp className="w-5 h-5 text-[var(--ink-secondary)] shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[var(--ink-secondary)] shrink-0" />
          )}
        </button>

        {showResearchSection && (
          <div className="px-6 pb-6 pt-2 border-t border-[var(--border-soft)] space-y-6">
            {/* Controlled Subtraction Ablation Note */}
            <div className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl p-4 text-[13.5px] text-[#7c3b07] flex items-start gap-2.5">
              <Info className="w-4.5 h-4.5 shrink-0 mt-0.5" />
              <div>
                <strong>Controlled component check (spatial subtraction):</strong>{" "}
                {data.subtraction_ablation.note}
              </div>
            </div>

            {/* Confusion Counts Table */}
            <div className="space-y-2 overflow-x-auto">
              <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                Confusion counts &amp; metrics at October 31, 2025 (
                {evalSet === "blind" ? "54 independent agreements" : "64 including follow-up"})
              </h3>
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)]">
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 px-2 text-right">Hits</th>
                    <th className="py-2 px-2 text-right">False alarms</th>
                    <th className="py-2 px-2 text-right">Correct neg.</th>
                    <th className="py-2 px-2 text-right">Missed</th>
                    <th className="py-2 px-2 text-right">Held (loss / other)</th>
                    <th className="py-2 px-2 text-right">Coverage</th>
                    <th className="py-2 px-2 text-right">Precision</th>
                    <th className="py-2 px-2 text-right">Recall</th>
                    <th className="py-2 pl-2 text-right">F1</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)] font-mono-tabular">
                  {(["basic", "twins", "full"] as const).map((k) => {
                    const s = activeEnd[k];
                    const name =
                      k === "basic"
                        ? "Simple greenness (NDVI)"
                        : k === "twins"
                        ? "Nearby forest comparison"
                        : "Full TwinCheck";
                    return (
                      <tr key={k} className={k === "full" ? "bg-[var(--bg-sage)] font-semibold" : ""}>
                        <td className="py-2.5 pr-3 font-sans">{name}</td>
                        <td className="py-2.5 px-2 text-right">{s.tp}</td>
                        <td className="py-2.5 px-2 text-right">{s.fp}</td>
                        <td className="py-2.5 px-2 text-right">{s.tn}</td>
                        <td className="py-2.5 px-2 text-right">{s.fn}</td>
                        <td className="py-2.5 px-2 text-right">
                          {s.wait_loss} / {s.wait_other}
                        </td>
                        <td className="py-2.5 px-2 text-right">{pct(s.coverage)}</td>
                        <td className="py-2.5 px-2 text-right">{pct(s.precision)}</td>
                        <td className="py-2.5 px-2 text-right">{pct(s.recall)}</td>
                        <td className="py-2.5 pl-2 text-right text-[var(--brand-forest)]">
                          {pct(s.f1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Reviewer Agreement Matrix & Quiet-Forest Control Experiment */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2.5">
                <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                  Human reviewer agreement matrix (70 real alerts)
                </h3>
                <table className="w-full text-[12.5px] border-collapse font-mono-tabular">
                  <thead>
                    <tr className="border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)]">
                      <th className="py-1.5 font-sans">R1 ↓ / R2 →</th>
                      {data.phase3_agreement.confusion_matrix.labels.map((l) => (
                        <th key={l} className="py-1.5 text-right font-sans">
                          {l}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {data.phase3_agreement.confusion_matrix.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        <td className="py-1.5 font-sans font-medium">
                          {data.phase3_agreement.confusion_matrix.labels[rIdx]}
                        </td>
                        {row.map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className={`py-1.5 text-right ${
                              rIdx === cIdx && val > 0 ? "font-bold text-[var(--brand-forest)]" : ""
                            }`}
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[12px] text-[var(--ink-muted)]">
                  {data.phase3_agreement.followup_note}
                </p>
              </div>

              <div className="lg:col-span-7 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2.5 overflow-x-auto">
                <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                  Held-out undisturbed forest control experiment (24 random areas, 480 controls)
                </h3>
                <table className="w-full text-[12.5px] border-collapse font-mono-tabular">
                  <thead>
                    <tr className="border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)]">
                      <th className="py-1.5 pr-2 font-sans">Sample</th>
                      <th className="py-1.5 px-1.5 font-sans">Checkpoint</th>
                      <th className="py-1.5 px-1.5 text-right">Total</th>
                      <th className="py-1.5 px-1.5 text-right">Supported</th>
                      <th className="py-1.5 px-1.5 text-right">Possible</th>
                      <th className="py-1.5 px-1.5 text-right">No loss</th>
                      <th className="py-1.5 px-1.5 text-right">Shared</th>
                      <th className="py-1.5 pl-1.5 text-right">Held</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {data.phase2_heldout.table.map((r, i) => (
                      <tr key={i} className={r.when === "Oct 31" ? "bg-white font-semibold" : ""}>
                        <td className="py-1.5 pr-2 font-sans">{r.sample}</td>
                        <td className="py-1.5 px-1.5 font-sans">{r.when}</td>
                        <td className="py-1.5 px-1.5 text-right">{r.total}</td>
                        <td className="py-1.5 px-1.5 text-right">{r.loss_supported}</td>
                        <td className="py-1.5 px-1.5 text-right">{r.possible_loss}</td>
                        <td className="py-1.5 px-1.5 text-right">{r.no_loss_seen}</td>
                        <td className="py-1.5 px-1.5 text-right">{r.shared_change}</td>
                        <td className="py-1.5 pl-1.5 text-right">{r.not_enough_evidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[12px] text-[var(--ink-muted)]">
                  Only 2 of 480 simulated undisturbed forest controls were flagged by Oct 31
                  (0.42%), while 57 of 65 high-confidence provider alerts were supported. The 0.42%
                  flag rate is a quiet-forest check, not an overall accuracy figure.
                </p>
              </div>
            </div>

            {/* Public 80-Case Ledger */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    Complete 80-case public validation ledger
                  </h3>
                  <p className="text-[12.5px] text-[var(--ink-muted)]">
                    Private reviewer spreadsheets, personal identities, and raw selection keys are
                    excluded.
                  </p>
                </div>
                <select
                  value={ledgerFilter}
                  onChange={(e) => setLedgerFilter(e.target.value)}
                  aria-label="Filter validation ledger by group"
                  className="text-[13px] bg-white border border-[var(--border-strong)] rounded-lg px-3 py-1.5"
                >
                  <option value="all">All 80 validation areas</option>
                  <option value="blind">Primary blind agreement (54)</option>
                  <option value="follow-up">Later follow-up review (10)</option>
                  <option value="control">Hidden undisturbed controls (10)</option>
                  <option value="unresolved">Unresolved / unscored (6)</option>
                </select>
              </div>

              <div className="max-h-[340px] overflow-y-auto border border-[var(--border-soft)] rounded-xl">
                <table className="w-full text-[12.5px] font-mono-tabular border-collapse">
                  <thead className="sticky top-0 bg-[var(--bg-page)] border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)]">
                    <tr>
                      <th className="py-2 px-3">Case</th>
                      <th className="py-2 px-3">Group</th>
                      <th className="py-2 px-3">Human label</th>
                      <th className="py-2 px-3">Simple</th>
                      <th className="py-2 px-3">Comparison</th>
                      <th className="py-2 px-3">TwinCheck</th>
                      <th className="py-2 px-3">Days to detect (S/C/T)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {filteredLedger.map((r) => (
                      <tr key={r.case} className="hover:bg-[var(--bg-page)]">
                        <td className="py-1.5 px-3 font-semibold">{r.case}</td>
                        <td className="py-1.5 px-3 font-sans">{r.sample}</td>
                        <td className="py-1.5 px-3">{r.reference}</td>
                        <td className="py-1.5 px-3">{r.basic}</td>
                        <td className="py-1.5 px-3">{r.twins}</td>
                        <td className="py-1.5 px-3">{r.full_reading.replaceAll("_", " ")}</td>
                        <td className="py-1.5 px-3 text-[var(--ink-muted)]">{r.days}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Phase 5 Watchdog Offline Replay Evaluation (kept strictly separate from Phase 3 blind benchmark) */}
      {watchdogEval && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-[var(--brand-forest)]">
              Phase 5 · Watchdog Workflow Replay Simulation
            </div>
            <h2 className="text-[20px] font-semibold text-[var(--ink-primary)]">
              How Watchdog behaves across archived alert timelines
            </h2>
            <p className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
              Separate from the Phase 3 blind benchmark above, we replayed hypothetical prospective
              early dismissals and holds (made using only each alert&apos;s first-day imagery)
              through all 29 Madre de Dios operational timelines. Curated demo cases (10) and
              backup operational cases (19) are shown separately.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4">
              <div className="text-[12.5px] text-[var(--ink-muted)]">
                Loss cases recovered after early dismissal
              </div>
              <div className="text-[24px] font-semibold text-[var(--brand-forest)] mt-1">
                {watchdogEval.dismissal_summary_all_29.potentially_incorrect_dismissals_recovered} of{" "}
                {watchdogEval.dismissal_summary_all_29.total_loss_supported_cases}
              </div>
              <div className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                Demo: {watchdogEval.dismissal_summary_demo_10.potentially_incorrect_dismissals_recovered}/
                {watchdogEval.dismissal_summary_demo_10.total_loss_supported_cases} · Backup:{" "}
                {watchdogEval.dismissal_summary_backup_19.potentially_incorrect_dismissals_recovered}/
                {watchdogEval.dismissal_summary_backup_19.total_loss_supported_cases}
              </div>
            </div>

            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4">
              <div className="text-[12.5px] text-[var(--ink-muted)]">
                Unchanged / seasonal cases falsely reopened
              </div>
              <div className="text-[24px] font-semibold text-[var(--ink-primary)] mt-1">
                {watchdogEval.dismissal_summary_all_29.unchanged_or_nonloss_unnecessarily_reopened}
              </div>
              <div className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                Cloud-only false reopenings:{" "}
                {watchdogEval.dismissal_summary_all_29.cloudy_only_reopens}
              </div>
            </div>

            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4">
              <div className="text-[12.5px] text-[var(--ink-muted)]">
                Holds woken up by informative imagery
              </div>
              <div className="text-[24px] font-semibold text-[var(--ink-primary)] mt-1">
                {watchdogEval.hold_summary_all.holds_returned_for_new_evidence} of{" "}
                {watchdogEval.hold_summary_all.total_hypothetical_holds}
              </div>
              <div className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                {watchdogEval.hold_summary_all.holds_remaining_inconclusive} stayed inconclusive
                (insufficient forest area)
              </div>
            </div>

            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4">
              <div className="text-[12.5px] text-[var(--ink-muted)]">
                Median wait to reopen dismissal
              </div>
              <div className="text-[24px] font-semibold text-[var(--ink-primary)] mt-1">
                {watchdogEval.dismissal_summary_all_29.median_days_decision_to_reopen ?? "—"} days
              </div>
              <div className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                {watchdogEval.dismissal_summary_all_29.median_days_contradictory_evidence_to_reopen ??
                  0}{" "}
                days after contradictory evidence arrives
              </div>
            </div>
          </div>

          <div className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl p-3.5 text-[13px] text-[#7c3b07]">
            <strong>Disclosure:</strong> These results measure deterministic Watchdog workflow
            replay using <em>hypothetical</em> prospective baseline decisions—not genuine historical
            human decisions and not an independent statistical accuracy benchmark. Full case-by-case
            tables and rule limitations are documented in <code>docs/PHASE5_RESULTS.md</code>.
          </div>
        </section>
      )}

      <div className="flex justify-center pt-2">
        <WorkspaceLink
          href="/how-it-works"
          className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--brand-forest)] hover:underline"
        >
          <BookOpen className="w-4 h-4" />
          <span>Want a plain-English guide to reviewing alerts? Read How it works →</span>
        </WorkspaceLink>
      </div>
    </div>
  );
}
