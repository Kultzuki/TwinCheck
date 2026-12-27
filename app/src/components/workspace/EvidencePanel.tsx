"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  HelpCircle,
  Info,
} from "lucide-react";
import type { CaseDetail, TimelineStep } from "@/lib/types";
import {
  buildQuestionEvidence,
  type QuestionEvidenceItem,
  type QuestionVerdict,
} from "@/lib/plain-language";

interface EvidencePanelProps {
  caseData: CaseDetail;
  activeStep: TimelineStep;
  scientificMode?: boolean;
}

function StatusTag({ verdict, label }: { verdict: QuestionVerdict; label: string }) {
  const styles: Record<QuestionVerdict, string> = {
    supports_loss: "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
    alternative: "bg-[var(--status-positive-bg)] text-[var(--status-positive)] border-[var(--status-positive-border)]",
    inconclusive: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
    context: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  };
  const Icon =
    verdict === "supports_loss"
      ? AlertTriangle
      : verdict === "alternative"
      ? CheckCircle2
      : verdict === "inconclusive"
      ? HelpCircle
      : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[12px] font-semibold whitespace-nowrap ${styles[verdict]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

const GROUP_META: Record<
  QuestionEvidenceItem["group"],
  { title: string; subtitle: string }
> = {
  supporting: {
    title: "Evidence supporting possible forest loss",
    subtitle: "Checks that point toward tree cover being removed here.",
  },
  alternatives: {
    title: "Alternative explanations checked",
    subtitle: "Natural or non-clearing causes that could explain the alert.",
  },
  inconclusive: {
    title: "Missing or inconclusive checks",
    subtitle: "Checks where clouds, limited passes, or sensor limits leave uncertainty.",
  },
  context: {
    title: "Location & background context",
    subtitle: "Additional facts about the surrounding landscape and reserve boundaries.",
  },
};

export function EvidencePanel({
  caseData,
  activeStep,
  scientificMode = false,
}: EvidencePanelProps) {
  const [openDetails, setOpenDetails] = useState<Record<string, boolean>>({});

  const opticalUpToDate = useMemo(
    () =>
      activeStep.optical ??
      caseData.final.optical.filter(
        (o) => o.date <= activeStep.as_of && o.known_at.slice(0, 10) <= activeStep.as_of
      ),
    [activeStep.optical, caseData.final.optical, activeStep.as_of]
  );

  const items = useMemo(
    () => buildQuestionEvidence(caseData, activeStep, opticalUpToDate),
    [caseData, activeStep, opticalUpToDate]
  );

  const grouped = useMemo(() => {
    const order: QuestionEvidenceItem["group"][] = [
      "supporting",
      "alternatives",
      "inconclusive",
      "context",
    ];
    return order
      .map((g) => ({
        group: g,
        meta: GROUP_META[g],
        items: items.filter((it) => it.group === g),
      }))
      .filter((section) => section.items.length > 0);
  }, [items]);

  const toggle = (id: string) =>
    setOpenDetails((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <section
      data-tour="evidence-review"
      aria-labelledby="evidence-review-heading"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-6"
    >
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
          <Compass className="w-4 h-4" aria-hidden="true" />
          <span>Supporting evidence &amp; alternative explanations</span>
        </div>
        <h2
          id="evidence-review-heading"
          className="text-[20px] sm:text-[22px] font-semibold tracking-tight text-[var(--ink-primary)]"
        >
          What does the rest of the satellite evidence show?
        </h2>
        <p className="text-[14.5px] text-[var(--ink-secondary)]">
          Each check answers a practical question about this location. Expand any item to inspect
          the underlying scientific measurements and data sources.
        </p>
      </div>

      <div className="space-y-6">
        {grouped.map((sec) => (
          <div key={sec.group} className="space-y-3">
            <div className="border-b border-[var(--border-soft)] pb-2">
              <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                {sec.meta.title}
              </h3>
              <p className="text-[13px] text-[var(--ink-muted)]">{sec.meta.subtitle}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {sec.items.map((item) => {
                const isExpanded = scientificMode || Boolean(openDetails[item.id]);
                return (
                  <article
                    key={item.id}
                    className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="text-[15px] font-semibold text-[var(--ink-primary)] leading-snug">
                          {item.question}
                        </h4>
                        <StatusTag verdict={item.verdict} label={item.statusLabel} />
                      </div>

                      <p className="text-[14.5px] font-medium text-[var(--ink-primary)]">
                        {item.answerHeadline}
                      </p>

                      <p className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
                        {item.explanation}
                      </p>

                      {item.limitation && (
                        <p className="text-[13px] text-[var(--ink-muted)] bg-white/80 border-l-2 border-[#d4a44d] pl-2.5 py-1.5 rounded-r">
                          <strong className="text-[var(--ink-secondary)]">Keep in mind:</strong>{" "}
                          {item.limitation}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[var(--border-soft)] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                        <span className="text-[var(--ink-muted)]">{item.observedWhen}</span>
                        <button
                          type="button"
                          onClick={() => toggle(item.id)}
                          aria-expanded={isExpanded}
                          className="inline-flex items-center gap-1 font-semibold text-[var(--brand-forest)] hover:underline"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <span>Scientific details</span>
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="bg-white border border-[var(--border-soft)] rounded-lg p-3 space-y-2 text-[12.5px]">
                          <p className="text-[var(--ink-secondary)]">
                            <strong>Why this check matters:</strong> {item.whyItMatters}
                          </p>
                          <p className="text-[var(--ink-muted)]">
                            <strong>Data source:</strong> {item.source}
                          </p>
                          <dl className="space-y-1 pt-1">
                            {item.measurements.map((m) => (
                              <div
                                key={m.label}
                                className="flex items-baseline justify-between gap-3 py-1 border-t border-[var(--border-soft)] first:border-t-0"
                              >
                                <dt className="text-[var(--ink-secondary)]">{m.label}</dt>
                                <dd className="font-mono-tabular font-medium text-[var(--ink-primary)] text-right">
                                  {m.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
