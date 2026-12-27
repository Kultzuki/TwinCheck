"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  PauseCircle,
  XCircle,
} from "lucide-react";
import type {
  CaseDetail,
  CaseSummary,
  DecisionAction,
  ReviewAnnotation,
  ReviewEvent,
  TimelineStep,
} from "@/lib/types";
import { addDaysIso, getReasonsForAction } from "@/lib/review-schema";
import {
  buildReadableEvidenceCitations,
  checkDecisionDiscrepancy,
  formatHumanDate,
} from "@/lib/plain-language";
import { withWorkspaceQuery, type WorkspaceMode } from "@/lib/workspace";
import { useWorkspace } from "@/components/WorkspaceProvider";

interface DecisionSectionProps {
  workspace?: WorkspaceMode;
  caseData: CaseDetail;
  activeStep: TimelineStep;
  annotations: ReviewAnnotation[];
  nextPendingCase: CaseSummary | null;
  onDraftDirtyChange?: (dirty: boolean) => void;
  onSubmit: (payload: {
    action: DecisionAction;
    reason_code: string;
    note: string;
    reviewer_id: string;
    evidence_as_of: string;
    evidence_refs: string[];
    annotation_ids: string[];
    expected_outcome: string | null;
    next_review_date: string | null;
  }) => Promise<ReviewEvent>;
}

const DECISION_OPTIONS: Array<{
  action: DecisionAction;
  title: string;
  description: string;
  consequence: string;
  accentCls: string;
  selectedCls: string;
  icon: typeof Flag;
}> = [
  {
    action: "escalate",
    title: "Flag for investigation",
    description:
      "The available evidence suggests that forest clearing may have occurred and further follow-up is needed.",
    consequence:
      "Saves your decision in the local review history (does not notify external authorities).",
    accentCls: "text-[var(--status-danger)]",
    selectedCls: "border-[var(--status-danger)] bg-[var(--status-danger-bg)] ring-1 ring-[var(--status-danger)]/30",
    icon: Flag,
  },
  {
    action: "hold",
    title: "Wait for more evidence",
    description:
      "Current images or comparison areas are insufficient to make a reliable decision right now.",
    consequence:
      "Places this alert on hold and records what future satellite passes should clarify.",
    accentCls: "text-[var(--status-warning)]",
    selectedCls: "border-[#d98218] bg-[var(--status-warning-bg)] ring-1 ring-[#d98218]/30",
    icon: PauseCircle,
  },
  {
    action: "dismiss",
    title: "Dismiss this alert",
    description:
      "The available evidence suggests this alert does not currently require further investigation.",
    consequence:
      "Records your reason and a checkable expectation for future satellite images.",
    accentCls: "text-[var(--ink-primary)]",
    selectedCls: "border-[var(--brand-forest)] bg-[var(--bg-sage)] ring-1 ring-[var(--brand-forest)]/30",
    icon: XCircle,
  },
];

export function DecisionSection({
  workspace = "normal",
  caseData,
  activeStep,
  annotations,
  nextPendingCase,
  onDraftDirtyChange,
  onSubmit,
}: DecisionSectionProps) {
  const { resetGeneration } = useWorkspace();
  const [selectedAction, setSelectedAction] = useState<DecisionAction | null>(null);
  const [draftAsOf, setDraftAsOf] = useState<string | null>(null);
  const [dateChangedNotice, setDateChangedNotice] = useState<string | null>(null);
  const [reasonCode, setReasonCode] = useState("");
  const [note, setNote] = useState("");
  const [reviewerId, setReviewerId] = useState(
    workspace === "demo" ? "Demo Reviewer (Simulated)" : "Reviewer-1"
  );
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [nextReviewDate, setNextReviewDate] = useState("");
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [selectedAnnIds, setSelectedAnnIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedEvent, setSavedEvent] = useState<ReviewEvent | null>(null);

  // Only annotations available at or before the active evidence checkpoint are eligible to cite
  const datedAnnotations = useMemo(
    () =>
      annotations.filter(
        (a) =>
          !a.archived &&
          a.image_date <= activeStep.as_of &&
          a.evidence_as_of <= activeStep.as_of
      ),
    [annotations, activeStep.as_of]
  );

  const readableCitations = useMemo(
    () => buildReadableEvidenceCitations(caseData, activeStep),
    [caseData, activeStep]
  );

  const reasons = useMemo(
    () => (selectedAction ? getReasonsForAction(selectedAction) : []),
    [selectedAction]
  );

  const discrepancy = useMemo(
    () =>
      selectedAction
        ? checkDecisionDiscrepancy(selectedAction, activeStep.reading)
        : null,
    [selectedAction, activeStep.reading]
  );

  // Clear local confirmation & draft state immediately after a demo workspace reset
  useEffect(() => {
    if (resetGeneration === 0) return;
    setSavedEvent(null);
    setSelectedAction(null);
    setDraftAsOf(null);
    setDateChangedNotice(null);
    setNote("");
    setError(null);
  }, [resetGeneration]);

  // Bind an open decision draft to its checkpoint: when the timeline date changes,
  // drop unavailable citations/annotations, recompute the follow-up date, and ask the reviewer to reconfirm.
  useEffect(() => {
    if (!selectedAction || !draftAsOf || draftAsOf === activeStep.as_of) return;
    const prevDate = draftAsOf;
    const permittedRefIds = new Set(readableCitations.map((c) => c.id));
    setSelectedRefs((prev) => {
      const kept = prev.filter((id) => permittedRefIds.has(id));
      return kept.length > 0
        ? kept
        : readableCitations.filter((c) => c.recommended).map((c) => c.id);
    });
    const permittedAnnIds = new Set(datedAnnotations.map((a) => a.id));
    setSelectedAnnIds((prev) => prev.filter((id) => permittedAnnIds.has(id)));
    const foundReason = getReasonsForAction(selectedAction).find((r) => r.code === reasonCode);
    if (foundReason?.defaultFollowUpDays) {
      setNextReviewDate(addDaysIso(activeStep.as_of, foundReason.defaultFollowUpDays));
    } else if (nextReviewDate && nextReviewDate <= activeStep.as_of) {
      setNextReviewDate(addDaysIso(activeStep.as_of, 10));
    }
    setDateChangedNotice(
      `Evidence date changed from ${formatHumanDate(prevDate)} to ${formatHumanDate(activeStep.as_of)}. Unavailable citations and map notes were removed and the default check date was updated. Please review and confirm before saving.`
    );
  }, [activeStep.as_of, selectedAction, draftAsOf, readableCitations, datedAnnotations, reasonCode, nextReviewDate]);

  useEffect(() => {
    if (workspace === "demo") {
      setReviewerId("Demo Reviewer (Simulated)");
      return;
    }
    try {
      const saved = window.localStorage.getItem("twincheck_reviewer_id");
      if (saved) setReviewerId(saved);
    } catch {
      // ignore
    }
  }, [workspace]);

  useEffect(() => {
    onDraftDirtyChange?.(Boolean(selectedAction && note.trim().length > 0));
  }, [selectedAction, note, onDraftDirtyChange]);

  const chooseAction = (action: DecisionAction) => {
    setSelectedAction(action);
    setDraftAsOf(activeStep.as_of);
    setDateChangedNotice(null);
    setSavedEvent(null);
    setError(null);
    const list = getReasonsForAction(action);
    const first = list[0];
    setReasonCode(first?.code ?? "");
    setExpectedOutcome(first?.defaultExpectedOutcome ?? "");
    setNextReviewDate(
      first?.defaultFollowUpDays
        ? addDaysIso(activeStep.as_of, first.defaultFollowUpDays)
        : ""
    );
    setSelectedRefs(readableCitations.filter((c) => c.recommended).map((c) => c.id));
    setSelectedAnnIds(datedAnnotations.map((a) => a.id));
  };

  const confirmDateChange = () => {
    setDraftAsOf(activeStep.as_of);
    setDateChangedNotice(null);
  };

  const handleReasonChange = (code: string) => {
    setReasonCode(code);
    const found = reasons.find((r) => r.code === code);
    if (found?.defaultExpectedOutcome) setExpectedOutcome(found.defaultExpectedOutcome);
    if (found?.defaultFollowUpDays) {
      setNextReviewDate(addDaysIso(activeStep.as_of, found.defaultFollowUpDays));
    }
  };

  const toggleRef = (id: string) =>
    setSelectedRefs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const toggleAnn = (id: string) =>
    setSelectedAnnIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAction) return;
    setError(null);
    if (draftAsOf && draftAsOf !== activeStep.as_of) {
      setError(
        `The reviewed evidence date changed to ${formatHumanDate(activeStep.as_of)}. Click "Confirm for ${formatHumanDate(activeStep.as_of, "short")}" first so citations and dates match.`
      );
      return;
    }
    if (note.trim().length < 10) {
      setError("Please write a short explanation (at least 10 characters) describing what you observed.");
      return;
    }
    if ((selectedAction === "dismiss" || selectedAction === "hold") && expectedOutcome.trim().length < 8) {
      setError("Please describe what you would expect to see in future clear satellite images.");
      return;
    }
    if (
      (selectedAction === "dismiss" || selectedAction === "hold") &&
      nextReviewDate &&
      nextReviewDate <= activeStep.as_of
    ) {
      setError(
        `The follow-up check date must be after ${formatHumanDate(activeStep.as_of)}.`
      );
      return;
    }

    const permittedRefIds = new Set(readableCitations.map((c) => c.id));
    const cleanRefs = selectedRefs.filter((id) => permittedRefIds.has(id));
    const permittedAnnIds = new Set(datedAnnotations.map((a) => a.id));
    const cleanAnnIds = selectedAnnIds.filter((id) => permittedAnnIds.has(id));

    setSubmitting(true);
    try {
      if (workspace !== "demo") {
        try {
          window.localStorage.setItem("twincheck_reviewer_id", reviewerId.trim() || "Reviewer-1");
        } catch {
          // ignore
        }
      }
      const ev = await onSubmit({
        action: selectedAction,
        reason_code: reasonCode,
        note: note.trim(),
        reviewer_id: reviewerId.trim() || "Reviewer-1",
        evidence_as_of: activeStep.as_of,
        evidence_refs: cleanRefs,
        annotation_ids: cleanAnnIds,
        expected_outcome: selectedAction === "escalate" ? null : expectedOutcome.trim(),
        next_review_date: selectedAction === "escalate" ? null : nextReviewDate || null,
      });
      setSavedEvent(ev);
      setSelectedAction(null);
      setDraftAsOf(null);
      setDateChangedNotice(null);
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your decision.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="decision-section"
      data-tour="decision-section"
      aria-labelledby="decision-heading"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-5 scroll-mt-20 lg:scroll-mt-44"
    >
      <div className="space-y-1">
        <div className="text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
          Record your decision
        </div>
        <h2
          id="decision-heading"
          className="text-[20px] sm:text-[22px] font-semibold tracking-tight text-[var(--ink-primary)]"
        >
          What should happen next for this alert?
        </h2>
        <p className="text-[14.5px] text-[var(--ink-secondary)]">
          Choose the option that best matches what you saw in the satellite imagery through{" "}
          <strong>{formatHumanDate(activeStep.as_of)}</strong>. Previous decisions are always kept
          in the review history.
        </p>
      </div>

      {/* Post-Decision Confirmation Card */}
      {savedEvent && (
        <div
          role="status"
          className="bg-[var(--status-positive-bg)] border border-[var(--status-positive-border)] rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[var(--status-positive)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-[15.5px] font-semibold text-[#114b27]">
                Decision saved to review history
              </div>
              <p className="text-[14px] text-[#1c5d35]">
                Recorded <strong>{savedEvent.reason_label}</strong> by {savedEvent.reviewer_id} for
                evidence through {formatHumanDate(savedEvent.evidence_as_of)}.
                {savedEvent.expected_outcome
                  ? ` Your future check expectation has been saved for later follow-up.`
                  : " Your decision is now included in exported case reports."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {nextPendingCase && nextPendingCase.id !== caseData.id && (
              <Link
                href={withWorkspaceQuery(`/cases/${nextPendingCase.id}`, workspace)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[14px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white transition-colors"
              >
                <span>Review next alert ({nextPendingCase.id})</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
            <Link
              href={withWorkspaceQuery("/", workspace)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[14px] font-medium bg-white border border-[var(--border-soft)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Return to all alerts
            </Link>
            <a
              href="#history-section"
              className="text-[13.5px] font-semibold text-[var(--brand-forest)] hover:underline px-1"
            >
              View in review history ↓
            </a>
          </div>
        </div>
      )}

      {/* Three Clear, Self-Explanatory Decision Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {DECISION_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = selectedAction === opt.action;
          return (
            <button
              key={opt.action}
              type="button"
              onClick={() => chooseAction(opt.action)}
              aria-pressed={active}
              className={`tc-btn-press text-left rounded-xl p-4 border flex flex-col justify-between gap-3 ${
                active
                  ? opt.selectedCls
                  : "bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)] hover:bg-white"
              }`}
            >
              <div className="space-y-1.5">
                <div className={`inline-flex items-center gap-2 text-[15.5px] font-semibold ${opt.accentCls}`}>
                  <Icon className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                  <span>{opt.title}</span>
                </div>
                <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
                  {opt.description}
                </p>
              </div>
              <p className="text-[12px] text-[var(--ink-muted)] pt-2 border-t border-[var(--border-soft)]">
                {opt.consequence}
              </p>
            </button>
          );
        })}
      </div>

      {/* Contextual Form for the Selected Decision */}
      {selectedAction && (
        <form
          onSubmit={handleSubmit}
          className="bg-[var(--bg-page)] border border-[var(--border-strong)] rounded-xl p-4 sm:p-5 space-y-4"
        >
          {/* Reconfirmation notice when reviewer moves the timeline while a draft is open */}
          {dateChangedNotice && draftAsOf !== activeStep.as_of && (
            <div
              role="alert"
              className="bg-[#fffbeb] border border-[#f59e0b] rounded-xl p-3.5 text-[13.5px] text-[#78350f] flex flex-wrap items-center justify-between gap-3"
            >
              <span>{dateChangedNotice}</span>
              <button
                type="button"
                onClick={confirmDateChange}
                className="px-3.5 py-1.5 rounded-lg bg-[#92400e] hover:bg-[#78350f] text-white text-[13px] font-semibold shrink-0"
              >
                Confirm for {formatHumanDate(activeStep.as_of, "short")}
              </button>
            </div>
          )}

          {/* Respectful Discrepancy Notice when decision conflicts with strong evidence */}
          {discrepancy && (
            <div
              role="alert"
              className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl p-3.5 text-[13.5px] text-[#7c3b07] flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{discrepancy}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="decision-reason"
                className="block text-[13.5px] font-semibold text-[var(--ink-primary)] mb-1.5"
              >
                Choose a reason
              </label>
              <select
                id="decision-reason"
                value={reasonCode}
                onChange={(e) => handleReasonChange(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-[var(--border-strong)] rounded-xl text-[14px]"
                required
              >
                {reasons.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="decision-reviewer"
                className="block text-[13.5px] font-semibold text-[var(--ink-primary)] mb-1.5"
              >
                Your name or reviewer ID
              </label>
              <input
                id="decision-reviewer"
                type="text"
                value={reviewerId}
                onChange={(e) => setReviewerId(e.target.value)}
                placeholder="e.g. Ana Silva or Reviewer-1"
                className="w-full px-3 py-2.5 bg-white border border-[var(--border-strong)] rounded-xl text-[14px]"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="decision-note"
              className="block text-[13.5px] font-semibold text-[var(--ink-primary)] mb-1.5"
            >
              Why did you make this decision?
            </label>
            <textarea
              id="decision-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Summarize what you saw in the before-and-after imagery, nearby forests, or cloud/radar checks..."
              className="w-full px-3.5 py-2.5 bg-white border border-[var(--border-strong)] rounded-xl text-[14px]"
              required
            />
          </div>

          {/* Only shown for Dismiss & Wait decisions */}
          {(selectedAction === "dismiss" || selectedAction === "hold") && (
            <div className="bg-[var(--status-info-bg)] border border-[var(--status-info-border)] rounded-xl p-4 space-y-3">
              <div>
                <div className="text-[14px] font-semibold text-[#123d5e]">
                  Watchdog monitoring — what should we check next?
                </div>
                <p className="text-[13px] text-[#1c527a] mt-0.5">
                  TwinCheck remembers why you{" "}
                  {selectedAction === "hold" ? "placed this alert on hold" : "dismissed this alert"}{" "}
                  and what you expect future clear images to show. After saving, you can advance
                  through later archived observations and run Watchdog to see whether new usable
                  evidence supports or contradicts your decision.
                </p>
                {reasons.find((r) => r.code === reasonCode)?.reopenTriggerHint && (
                  <p className="text-[12.5px] text-[#123d5e] mt-1.5 bg-white/70 rounded-lg px-3 py-1.5 border border-[var(--status-info-border)]">
                    <strong>When Watchdog will revisit this:</strong>{" "}
                    {reasons.find((r) => r.code === reasonCode)?.reopenTriggerHint}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label
                    htmlFor="decision-expected"
                    className="block text-[13px] font-semibold text-[var(--ink-primary)] mb-1"
                  >
                    What would you expect to see in future images?
                  </label>
                  <input
                    id="decision-expected"
                    type="text"
                    value={expectedOutcome}
                    onChange={(e) => setExpectedOutcome(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[var(--border-strong)] rounded-lg text-[13.5px]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="decision-next-date"
                    className="block text-[13px] font-semibold text-[var(--ink-primary)] mb-1"
                  >
                    When to check again
                  </label>
                  <input
                    id="decision-next-date"
                    type="date"
                    min={addDaysIso(activeStep.as_of, 1)}
                    value={nextReviewDate}
                    onChange={(e) => setNextReviewDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[var(--border-strong)] rounded-lg text-[13.5px]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Readable Evidence Citations */}
          <div className="space-y-2">
            <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
              Which evidence helped you decide?
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {readableCitations.map((c) => {
                const checked = selectedRefs.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-[13px] cursor-pointer transition-colors ${
                      checked
                        ? "bg-[var(--bg-sage)] border-[var(--brand-forest)] text-[var(--ink-primary)]"
                        : "bg-white border-[var(--border-soft)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRef(c.id)}
                      className="accent-[var(--brand-forest)] mt-0.5 w-4 h-4 shrink-0"
                    />
                    <span>{c.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {datedAnnotations.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                Include your map notes ({selectedAnnIds.filter((id) => datedAnnotations.some((a) => a.id === id)).length} selected)
              </div>
              <div className="space-y-1.5">
                {datedAnnotations.map((a) => (
                  <label
                    key={a.id}
                    className="flex items-center gap-2.5 text-[13px] bg-white px-3 py-2 rounded-lg border border-[var(--border-soft)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedAnnIds.includes(a.id)}
                      onChange={() => toggleAnn(a.id)}
                      className="accent-[var(--brand-forest)] w-4 h-4"
                    />
                    <span className="font-medium text-[var(--ink-primary)]">{a.label}</span>
                    <span className="text-[12px] text-[var(--ink-muted)] ml-auto">
                      {formatHumanDate(a.image_date, "short")}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-[13.5px] font-medium"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-soft)]">
            <span className="text-[12.5px] text-[var(--ink-muted)]">
              Your decision will be saved in the review history for evidence through{" "}
              {formatHumanDate(activeStep.as_of)}.
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedAction(null);
                  setDraftAsOf(null);
                  setDateChangedNotice(null);
                }}
                className="px-4 py-2 rounded-xl text-[13.5px] font-medium bg-white border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || Boolean(draftAsOf && draftAsOf !== activeStep.as_of)}
                className={`px-5 py-2 rounded-xl text-[14px] font-semibold text-white disabled:opacity-50 transition-colors ${
                  selectedAction === "escalate"
                    ? "bg-[var(--status-danger)] hover:bg-[#911c13]"
                    : selectedAction === "hold"
                    ? "bg-[#b45309] hover:bg-[#92400e]"
                    : "bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)]"
                }`}
              >
                {submitting
                  ? "Saving..."
                  : selectedAction === "escalate"
                  ? "Save flag for investigation"
                  : selectedAction === "hold"
                  ? "Save wait for evidence"
                  : "Save dismissal"}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
