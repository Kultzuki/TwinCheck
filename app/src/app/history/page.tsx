import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Download,
  History,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { loadCasesManifest } from "@/lib/data-loader";
import { getAllCaseStates, listAllEvents } from "@/lib/db";
import { resolveWorkspaceFromSearchParams, withWorkspaceQuery } from "@/lib/workspace";
import { ReviewStatusBadge } from "@/components/ui/Badges";
import { AuditVerifyTool } from "@/components/audit/AuditVerifyTool";
import {
  buildAlertHeadline,
  formatHumanDate,
  formatStoredEvidenceRef,
} from "@/lib/plain-language";

export const dynamic = "force-dynamic";

export default async function ReviewHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const workspace = resolveWorkspaceFromSearchParams(sp);
  const manifest = loadCasesManifest();
  const events = listAllEvents(workspace);
  const states = getAllCaseStates(workspace);
  const caseById = new Map(manifest.cases.map((c) => [c.id, c]));
  const wsHref = (href: string) => withWorkspaceQuery(href, workspace);

  const reviewedCount = Object.values(states).filter((s) => s.status !== "pending").length;
  const reopenedCount = Object.values(states).filter((s) => s.status === "reopened").length;
  const flaggedCount = Object.values(states).filter((s) => s.status === "escalated").length;
  const holdCount = Object.values(states).filter((s) => s.status === "hold").length;
  const dismissedCount = Object.values(states).filter((s) => s.status === "dismissed").length;

  return (
    <div className="max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
      <header className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-4">
        <Link
          href={wsHref("/")}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--brand-forest)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to forest alerts</span>
        </Link>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-[var(--ink-primary)] flex items-center gap-2.5">
              <History className="w-7 h-7 text-[var(--brand-forest)]" aria-hidden="true" />
              <span>
                {workspace === "demo" ? "Demonstration review history" : "Review history"}
              </span>
            </h1>
            <p className="text-[15px] text-[var(--ink-secondary)]">
              {workspace === "demo"
                ? `Isolated demonstration records across ${manifest.case_count} Madre de Dios forest alerts. These records never mix with your normal review history.`
                : `A complete chronological record of every decision and map note saved across all ${manifest.case_count} Madre de Dios forest alerts.`}
            </p>
          </div>
          <Link
            href={wsHref("/")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-[14px] font-semibold shrink-0 self-start"
          >
            <span>Open alerts queue</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5">
            <div className="text-[12.5px] text-[var(--ink-muted)]">Alerts reviewed</div>
            <div className="text-[22px] font-semibold text-[var(--ink-primary)]">
              {reviewedCount} <span className="text-[13px] font-normal text-[var(--ink-muted)]">of {manifest.case_count}</span>
            </div>
          </div>
          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5">
            <div className="text-[12.5px] text-[var(--ink-muted)]">Flagged for investigation</div>
            <div className="text-[22px] font-semibold text-[var(--status-danger)]">{flaggedCount}</div>
          </div>
          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5">
            <div className="text-[12.5px] text-[var(--ink-muted)]">Waiting for more evidence</div>
            <div className="text-[22px] font-semibold text-[var(--status-warning)]">{holdCount}</div>
          </div>
          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5">
            <div className="text-[12.5px] text-[var(--ink-muted)]">Dismissed / Reopened</div>
            <div className="text-[22px] font-semibold text-[var(--ink-primary)]">
              {dismissedCount} /{" "}
              <span className={reopenedCount > 0 ? "text-[#b45309]" : ""}>{reopenedCount}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Standalone Export & Audit-Chain Verifier */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5">
        <AuditVerifyTool workspace={workspace} headingLevel="h2" />
      </section>

      {events.length === 0 ? (
        <section className="bg-[var(--bg-surface)] border border-dashed border-[var(--border-strong)] rounded-2xl p-10 text-center space-y-3">
          <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
            {workspace === "demo"
              ? "No demonstration decisions recorded yet"
              : "No review decisions recorded yet"}
          </h2>
          <p className="text-[14.5px] text-[var(--ink-secondary)] max-w-lg mx-auto">
            Open any forest alert, compare the before-and-after satellite imagery, and save your
            first decision or map note. Every entry will appear here automatically.
          </p>
          <Link
            href={wsHref(`/cases/${manifest.cases[0]?.id ?? "MDD-0235"}`)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-[14.5px] font-semibold mt-2"
          >
            <span>Review the most urgent alert</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </section>
      ) : (
        <section className="space-y-3">
          {events.map((ev) => {
            const c = caseById.get(ev.case_id);
            const status =
              ev.decision_action === "escalate"
                ? "escalated"
                : ev.decision_action === "dismiss"
                ? "dismissed"
                : ev.decision_action === "hold"
                ? "hold"
                : ev.event_type === "case_reopened"
                ? "reopened"
                : null;
            const isWatchdogCheck =
              ev.event_type === "watchdog_checked" ||
              ev.event_type === "watchdog_no_usable_evidence" ||
              ev.event_type === "watchdog_evidence_updated";
            const headline = c
              ? buildAlertHeadline(c.reading, c.protected, null, c.river_status)
              : `Alert ${ev.case_id}`;

            return (
              <article
                key={ev.event_uuid}
                className={`border rounded-2xl p-5 space-y-3 ${
                  ev.event_type === "case_reopened"
                    ? "bg-[#fffbeb] border-[#f59e0b]"
                    : "bg-[var(--bg-surface)] border-[var(--border-soft)]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {status ? (
                        <ReviewStatusBadge status={status} compact />
                      ) : isWatchdogCheck ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-sage)] text-[var(--brand-forest)] border border-[#b8d8c8] text-[12px] font-semibold">
                          <RefreshCw className="w-3 h-3" />
                          <span>Watchdog check</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--status-info-bg)] text-[var(--status-info)] border border-[var(--status-info-border)] text-[12px] font-semibold">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Map note</span>
                        </span>
                      )}
                      <span className="font-mono-tabular text-[13px] font-semibold text-[var(--ink-secondary)]">
                        {ev.case_id}
                      </span>
                      <span className="text-[13px] text-[var(--ink-muted)]">·</span>
                      <span className="text-[13px] text-[var(--ink-secondary)]">
                        {ev.reason_label ?? "Activity recorded"}
                      </span>
                    </div>
                    <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                      {headline}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={wsHref(`/api/cases/${ev.case_id}/export`)}
                      download={
                        workspace === "demo"
                          ? `TwinCheck_DEMO_${ev.case_id}_report.json`
                          : `TwinCheck_${ev.case_id}_report.json`
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium bg-[var(--bg-page)] border border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export</span>
                    </a>
                    <Link
                      href={wsHref(`/cases/${ev.case_id}`)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold bg-[var(--bg-sage)] text-[var(--brand-forest)] hover:bg-[var(--brand-forest)] hover:text-white transition-colors"
                    >
                      <span>Open alert</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                <p className="text-[14.5px] text-[var(--ink-primary)] leading-relaxed">{ev.note}</p>

                {ev.expected_outcome && (
                  <div className="bg-[var(--status-info-bg)] border border-[var(--status-info-border)] rounded-xl px-3.5 py-2.5 text-[13.5px] text-[#123d5e] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>What to check next:</strong> {ev.expected_outcome}
                    </span>
                    {ev.next_review_date && (
                      <span className="inline-flex items-center gap-1 text-[12.5px]">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Follow-up: {formatHumanDate(ev.next_review_date)}</span>
                      </span>
                    )}
                  </div>
                )}

                {ev.evidence_refs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {ev.evidence_refs.map((r) => (
                      <span
                        key={r}
                        className="text-[12px] px-2.5 py-0.5 rounded-full bg-[var(--bg-page)] border border-[var(--border-soft)] text-[var(--ink-secondary)]"
                      >
                        {formatStoredEvidenceRef(r)}
                      </span>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--ink-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      Saved {new Date(ev.created_at).toLocaleString()} by{" "}
                      <strong className="text-[var(--ink-secondary)]">{ev.reviewer_id}</strong>
                    </span>
                  </span>
                  <span>Reviewed evidence through {formatHumanDate(ev.evidence_as_of)}</span>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
