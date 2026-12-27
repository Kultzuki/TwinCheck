"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  List,
  Map as MapIcon,
  Play,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { CasesManifest } from "@/lib/types";
import { withWorkspaceQuery, WORKSPACE_QUERY_PARAM, type WorkspaceMode } from "@/lib/workspace";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { FirstVisitIntro } from "@/components/tour/FirstVisitIntro";
import { OverviewMap, type QueueCase } from "./OverviewMap";
import {
  EvidenceSummaryBadge,
  PriorityPill,
  ReviewStatusBadge,
} from "@/components/ui/Badges";
import {
  buildAlertHeadline,
  buildQueuePlainReason,
  formatHumanDate,
  formatPlaceName,
} from "@/lib/plain-language";

type SortKey = "priority" | "lost_ha" | "first_date" | "id";

interface QueueClientProps {
  workspace?: WorkspaceMode;
  initialManifest: Omit<CasesManifest, "cases"> & { cases: QueueCase[] };
}

const INTRO_DISMISSED_KEY = "twincheck_welcome_seen_v6";

export function QueueClient({ workspace = "normal", initialManifest }: QueueClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { startTour } = useWorkspace();
  const wsHref = (href: string) => withWorkspaceQuery(href, workspace);
  const cases = initialManifest.cases;

  // Preserve search, filter, and sort state in URL parameters
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") ?? "all");
  const [readingFilter, setReadingFilter] = useState(searchParams.get("evidence") ?? "all");
  const [onlyProtected, setOnlyProtected] = useState(searchParams.get("protected") === "1");
  const [onlyFeatured, setOnlyFeatured] = useState(searchParams.get("featured") === "1");
  const [onlyMonitored, setOnlyMonitored] = useState(searchParams.get("monitored") === "1");
  const [sortBy, setSortBy] = useState<SortKey>(
    (searchParams.get("sort") as SortKey) || "priority"
  );
  const [selectedId, setSelectedId] = useState<string | null>(cases[0]?.id ?? null);
  const [expandedPriorityId, setExpandedPriorityId] = useState<string | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(INTRO_DISMISSED_KEY) !== "1") {
        setShowWelcome(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const dismissWelcome = () => {
    setShowWelcome(false);
    try {
      window.localStorage.setItem(INTRO_DISMISSED_KEY, "1");
    } catch {
      // ignore
    }
  };

  // Sync URL query params cleanly while preserving workspace=demo
  useEffect(() => {
    const params = new URLSearchParams();
    if (workspace === "demo") params.set(WORKSPACE_QUERY_PARAM, "demo");
    if (search.trim()) params.set("q", search.trim());
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (readingFilter !== "all") params.set("evidence", readingFilter);
    if (onlyProtected) params.set("protected", "1");
    if (onlyFeatured) params.set("featured", "1");
    if (onlyMonitored) params.set("monitored", "1");
    if (sortBy !== "priority") params.set("sort", sortBy);
    const qs = params.toString();
    const target = qs ? `/?${qs}` : "/";
    window.history.replaceState(null, "", target);
  }, [workspace, search, statusFilter, readingFilter, onlyProtected, onlyFeatured, onlyMonitored, sortBy]);

  const stats = useMemo(() => {
    const pending = cases.filter((c) => c.workflow.status === "pending").length;
    const reopened = cases.filter((c) => c.workflow.status === "reopened").length;
    const urgent = cases.filter((c) => c.priority.tier === "Urgent").length;
    const reviewed = cases.filter((c) => c.workflow.status !== "pending").length;
    const escalated = cases.filter((c) => c.workflow.status === "escalated").length;
    const hold = cases.filter((c) => c.workflow.status === "hold").length;
    const dismissed = cases.filter((c) => c.workflow.status === "dismissed").length;
    const monitored = cases.filter(
      (c) =>
        c.workflow.status === "dismissed" ||
        c.workflow.status === "hold" ||
        c.workflow.status === "reopened"
    ).length;
    const inParks = cases.filter((c) => c.protected.length > 0).length;
    const needsMoreImages = cases.filter(
      (c) => c.reading === "not_enough_evidence" || c.reading === "possible_loss"
    ).length;
    const totalVisibleLossHa = cases.reduce((acc, c) => acc + (c.lost_ha ?? 0), 0);
    return {
      pending,
      reopened,
      urgent,
      reviewed,
      escalated,
      hold,
      dismissed,
      monitored,
      inParks,
      needsMoreImages,
      totalVisibleLossHa,
    };
  }, [cases]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = cases.filter((c) => {
      if (q) {
        const place = formatPlaceName(c.protected, null, c.river_status);
        const headline = buildAlertHeadline(c.reading, c.protected, null, c.river_status);
        const hay = `${c.id} ${place} ${headline} ${c.protected.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== "all" && c.workflow.status !== statusFilter) return false;
      if (readingFilter !== "all" && c.reading !== readingFilter) return false;
      if (onlyProtected && c.protected.length === 0) return false;
      if (onlyFeatured && c.role !== "demo") return false;
      if (
        onlyMonitored &&
        c.workflow.status !== "dismissed" &&
        c.workflow.status !== "hold" &&
        c.workflow.status !== "reopened"
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      // Always surface reopened alerts at the top of priority ordering so they are never missed
      if (sortBy === "priority") {
        const aRe = a.workflow.status === "reopened" ? 1 : 0;
        const bRe = b.workflow.status === "reopened" ? 1 : 0;
        if (aRe !== bRe) return bRe - aRe;
      }
      switch (sortBy) {
        case "priority":
          return b.priority.score - a.priority.score || (b.lost_ha ?? 0) - (a.lost_ha ?? 0);
        case "lost_ha":
          return (b.lost_ha ?? -1) - (a.lost_ha ?? -1) || b.forest_ha - a.forest_ha;
        case "first_date":
          return b.first_date.localeCompare(a.first_date);
        case "id":
          return a.id.localeCompare(b.id);
      }
    });
  }, [cases, search, statusFilter, readingFilter, onlyProtected, onlyFeatured, onlyMonitored, sortBy]);

  const mostUrgentNext = useMemo(() => {
    return (
      cases.find((c) => c.workflow.status === "reopened") ??
      cases.find((c) => c.workflow.status === "pending") ??
      cases.find((c) => c.workflow.status === "hold") ??
      cases[0]
    );
  }, [cases]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      statusFilter !== "all" ||
      readingFilter !== "all" ||
      onlyProtected ||
      onlyFeatured ||
      onlyMonitored
  );

  const clearAllFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setReadingFilter("all");
    setOnlyProtected(false);
    setOnlyFeatured(false);
    setOnlyMonitored(false);
  };

  return (
    <div className="max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
      {/* Clear, Compact Opening Header so alerts & regional map appear above the fold at 1366x768 */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] font-medium text-[var(--brand-forest)]">
              <span>Madre de Dios, Peru</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ink-muted)] font-normal">
                Archived satellite dataset (Aug–Oct 2025, not a live feed)
              </span>
            </div>
            <h1 className="text-[23px] sm:text-[27px] font-semibold tracking-tight text-[var(--ink-primary)] leading-tight">
              {stats.pending > 0
                ? `${stats.pending} forest alert${stats.pending === 1 ? "" : "s"} need your review`
                : `All ${cases.length} forest alerts have been reviewed`}
            </h1>
            <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
              Compare dated satellite images with nearby undisturbed forests, check clouds or
              seasonal drying, and record decisions that Watchdog can revisit when new imagery
              arrives.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {mostUrgentNext && (
              <Link
                href={wsHref(`/cases/${mostUrgentNext.id}`)}
                className="inline-flex items-center justify-center gap-2 px-4.5 py-2.5 rounded-xl text-[14.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white shadow-xs transition-colors"
              >
                <span>
                  {stats.reviewed > 0 ? "Continue reviewing" : "Review the most urgent alert"}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
            <button
              type="button"
              onClick={startTour}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-[14px] font-medium text-[var(--brand-forest)] bg-[var(--bg-sage)] hover:bg-[#d8ebe1] border border-[#c6ded1] transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guided tour</span>
            </button>
            <Link
              href={wsHref("/how-it-works")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-[14px] font-medium text-[var(--ink-primary)] bg-[var(--bg-page)] hover:bg-[var(--bg-subtle)] border border-[var(--border-soft)] transition-colors"
            >
              <BookOpen className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
              <span>How it works</span>
            </Link>
          </div>
        </div>

        {/* Reopened-by-Watchdog Alert Banner (only shown when real reopened cases exist) */}
        {stats.reopened > 0 && (
          <div
            role="status"
            className="bg-[#fffbeb] border-2 border-[#f59e0b] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-[#78350f]">
              <RotateCcw className="w-5 h-5 text-[#b45309] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-[14px]">
                <strong className="text-[#451a03]">
                  {stats.reopened} alert{stats.reopened === 1 ? "" : "s"} reopened by Watchdog for
                  another look.
                </strong>{" "}
                New archived satellite evidence no longer matches an earlier dismissal or hold.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === "reopened" ? "all" : "reopened")
              }
              className="px-3.5 py-2 rounded-xl text-[13.5px] font-semibold bg-[#92400e] hover:bg-[#78350f] text-white shrink-0 transition-colors"
            >
              {statusFilter === "reopened" ? "Show all alerts" : "Show reopened alerts"}
            </button>
          </div>
        )}

        {/* 3 Calm Summary Callouts (compact so alert cards + map stay visible above fold) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")}
            className={`text-left rounded-xl px-3.5 py-2.5 border transition-colors ${
              statusFilter === "pending"
                ? "bg-[var(--bg-sage)] border-[var(--brand-forest)]"
                : "bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                Needs review
              </span>
              <span className="text-[12px] text-[var(--ink-muted)]">Waiting for decision</span>
            </div>
            <div className="text-[22px] font-semibold text-[var(--ink-primary)] leading-tight mt-0.5">
              {stats.pending}
              <span className="text-[13px] font-normal text-[var(--ink-muted)] ml-1.5">
                of {cases.length} alerts
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSortBy("priority");
              setReadingFilter(readingFilter === "loss_supported" ? "all" : "loss_supported");
            }}
            className={`text-left rounded-xl px-3.5 py-2.5 border transition-colors ${
              readingFilter === "loss_supported"
                ? "bg-[var(--status-danger-bg)] border-[var(--status-danger)]"
                : "bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                Urgent priority
              </span>
              <span className="text-[12px] text-[var(--ink-muted)]">Strong loss or reserves</span>
            </div>
            <div className="text-[22px] font-semibold text-[var(--status-danger)] leading-tight mt-0.5">
              {stats.urgent}
              <span className="text-[13px] font-normal text-[var(--ink-muted)] ml-1.5">
                alerts
              </span>
            </div>
          </button>

          <Link
            href={wsHref("/history")}
            className="text-left rounded-xl px-3.5 py-2.5 border bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)] transition-colors block"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                Reviewed so far
              </span>
              <span className="text-[12px] text-[var(--ink-muted)]">
                {stats.escalated} flagged · {stats.hold} hold · {stats.dismissed} dismissed
              </span>
            </div>
            <div className="text-[22px] font-semibold text-[var(--brand-forest)] leading-tight mt-0.5">
              {stats.reviewed}
              <span className="text-[13px] font-normal text-[var(--ink-muted)] ml-1.5">
                saved
              </span>
            </div>
          </Link>
        </div>

        {/* Progressive disclosure for secondary statistics & priority explanation */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            aria-expanded={showBreakdown}
            className="inline-flex items-center gap-1.5 font-medium text-[var(--brand-forest)] hover:underline py-0.5"
          >
            {showBreakdown ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            <span>
              {showBreakdown
                ? "Hide dataset breakdown & priority explanation"
                : "View dataset breakdown & how alerts are ordered"}
            </span>
          </button>
          {!showWelcome && (
            <button
              type="button"
              onClick={() => setShowWelcome(true)}
              className="inline-flex items-center gap-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] py-0.5"
            >
              <HelpCircle className="w-4 h-4" />
              <span>Show welcome introduction</span>
            </button>
          )}
        </div>

        {showBreakdown && (
          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-4 text-[14px]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-[12.5px] text-[var(--ink-muted)]">Inside protected areas</div>
                <div className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {stats.inParks} alerts
                </div>
              </div>
              <div>
                <div className="text-[12.5px] text-[var(--ink-muted)]">Detected loss inside outlines</div>
                <div className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {stats.totalVisibleLossHa.toFixed(1)} ha
                </div>
              </div>
              <div>
                <div className="text-[12.5px] text-[var(--ink-muted)]">Needs more imagery</div>
                <div className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {stats.needsMoreImages} alert{stats.needsMoreImages === 1 ? "" : "s"}
                </div>
              </div>
              <div>
                <div className="text-[12.5px] text-[var(--ink-muted)]">Highlighted example cases</div>
                <div className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  10 primary scenarios
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-soft)] space-y-2">
              <div className="font-semibold text-[var(--ink-primary)]">
                How alerts are ordered (Priority is NOT a probability)
              </div>
              <p className="text-[13.5px] text-[var(--ink-secondary)]">
                Review priority helps you decide which alerts to look at first using transparent
                rules: strong vegetation loss signals, overlap with protected reserves, size of the
                affected forest area, cloud-penetrating radar agreement, nearby clearing, and
                contradictory alert withdrawals. A priority score (for example, 80) is an ordering
                guide—never a percentage chance of deforestation.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Optional Non-Blocking First-Time Introduction */}
      <FirstVisitIntro
        open={showWelcome}
        variant="inline"
        onStartGuided={() => {
          dismissWelcome();
          startTour();
        }}
        onExploreAlerts={dismissWelcome}
        onSkip={dismissWelcome}
      />

      {/* Search, Filters & Mobile View Switch */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              data-shortcut-search="true"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by reserve, location, or alert ID (press / to focus)..."
              aria-label="Search alerts"
              className="w-full pl-10 pr-4 py-2 text-[14px] bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl focus:bg-white focus:border-[var(--brand-forest)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ink-muted)] mr-1">
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Filter:</span>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by review status"
              className="w-full sm:w-auto text-[13.5px] bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2 text-[var(--ink-primary)] max-w-full"
            >
              <option value="all">All review statuses</option>
              <option value="reopened">Reopened by Watchdog ({stats.reopened})</option>
              <option value="pending">Not yet reviewed</option>
              <option value="escalated">Flagged for investigation</option>
              <option value="hold">Waiting for more evidence</option>
              <option value="dismissed">Dismissed</option>
            </select>

            <select
              value={readingFilter}
              onChange={(e) => setReadingFilter(e.target.value)}
              aria-label="Filter by what the evidence suggests"
              className="w-full sm:w-auto text-[13.5px] bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2 text-[var(--ink-primary)] max-w-full"
            >
              <option value="all">All evidence types</option>
              <option value="loss_supported">Likely forest loss</option>
              <option value="not_enough_evidence">More evidence needed</option>
              <option value="shared_change">Similar to nearby forest (seasonal)</option>
              <option value="no_loss_seen">No loss observed</option>
              <option value="not_forest_before">Not forest beforehand</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sort alerts"
              className="w-full sm:w-auto text-[13.5px] bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2 text-[var(--ink-primary)] max-w-full"
            >
              <option value="priority">Sort: Most urgent first</option>
              <option value="lost_ha">Sort: Largest forest loss</option>
              <option value="first_date">Sort: Most recent alert date</option>
              <option value="id">Sort: Alert ID</option>
            </select>
          </div>
        </div>

        {/* Quick Toggle Filters & Active Filter Status */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyProtected((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${
                onlyProtected
                  ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                  : "bg-[var(--bg-page)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
              }`}
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Inside protected areas only</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyMonitored((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${
                onlyMonitored
                  ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                  : "bg-[var(--bg-page)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Watchdog monitored ({stats.monitored})</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyFeatured((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${
                onlyFeatured
                  ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                  : "bg-[var(--bg-page)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span>10 featured example cases</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[13px] font-medium text-[var(--status-danger)] hover:underline"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear all filters</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between w-full sm:w-auto gap-3">
            <span className="text-[13.5px] text-[var(--ink-secondary)]">
              Showing <strong className="text-[var(--ink-primary)]">{filtered.length}</strong> of{" "}
              {cases.length} alerts
            </span>

            {/* Mobile List / Map toggle */}
            <div className="inline-flex lg:hidden rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page)] p-0.5 text-[13px]">
              <button
                type="button"
                onClick={() => setMobileView("list")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium ${
                  mobileView === "list"
                    ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileView("map")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium ${
                  mobileView === "map"
                    ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Map</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Split: Scannable Alert Cards + Sticky Regional Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Alert Cards List */}
        <section
          data-tour="alert-queue"
          aria-label="Prioritized forest alerts"
          className={`lg:col-span-7 space-y-3 ${mobileView === "map" ? "hidden lg:block" : "block"}`}
        >
          {filtered.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-10 text-center space-y-3">
              <p className="text-[16px] font-semibold text-[var(--ink-primary)]">
                No alerts match your current filters
              </p>
              <p className="text-[14.5px] text-[var(--ink-secondary)]">
                Try clearing a filter or searching for another location or alert ID.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-4 py-2 rounded-xl bg-[var(--brand-forest)] text-white text-[14px] font-semibold"
              >
                Show all {cases.length} alerts
              </button>
            </div>
          ) : (
            filtered.map((c) => {
              const isSelected = c.id === selectedId;
              const isPriorityOpen = expandedPriorityId === c.id;
              const headline = buildAlertHeadline(
                c.reading,
                c.protected,
                null,
                c.river_status
              );
              const plainReason = buildQueuePlainReason(c);

              return (
                <article
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`bg-[var(--bg-surface)] rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer ${
                    c.workflow.status === "reopened"
                      ? "border-[#f59e0b] bg-[#fffdf5] ring-1 ring-[#f59e0b]/30 shadow-xs"
                      : isSelected
                      ? "border-[var(--brand-forest)] ring-1 ring-[var(--brand-forest)]/25 shadow-sm"
                      : "border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    {/* Crisp Satellite Preview */}
                    <img
                      src={c.thumb}
                      alt={`Latest clear satellite image for ${c.id}`}
                      className="w-full sm:w-22 h-36 sm:h-22 rounded-xl object-cover border border-[var(--border-soft)] shrink-0 bg-[#101c18]"
                      loading="lazy"
                    />

                    <div className="flex-1 min-w-0 space-y-2.5 w-full">
                      {/* Location-first headline + primary action */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--ink-muted)]">
                            <span className="font-mono-tabular font-medium text-[var(--ink-secondary)]">
                              {c.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Alert date {formatHumanDate(c.first_date, "short")}</span>
                            {c.protected.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[var(--brand-forest)] font-medium">
                                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                                  Protected reserve
                                </span>
                              </>
                            )}
                          </div>
                          <h2 className="text-[16.5px] font-semibold text-[var(--ink-primary)] leading-snug mt-0.5">
                            {headline}
                          </h2>
                        </div>

                        <Link
                          href={wsHref(`/cases/${c.id}`)}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-semibold bg-[var(--bg-sage)] text-[var(--brand-forest)] hover:bg-[var(--brand-forest)] hover:text-white transition-colors shrink-0"
                        >
                          <span>Review alert</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>

                      {/* Plain-English reason why it needs attention */}
                      <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
                        {plainReason}
                      </p>

                      {/* Reopened explanation or active Watchdog monitoring note */}
                      {c.workflow.status === "reopened" && c.workflow.reopen_event?.watchdog_payload && (
                        <div className="bg-[#fef3c7]/70 border border-[#f59e0b]/60 rounded-xl px-3.5 py-2 text-[13px] text-[#78350f]">
                          <strong>Why it returned:</strong>{" "}
                          {c.workflow.reopen_event.watchdog_payload.plain_summary}
                        </div>
                      )}
                      {(c.workflow.status === "dismissed" || c.workflow.status === "hold") &&
                        c.workflow.latest_decision && (
                          <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3.5 py-2 text-[12.5px] text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2">
                            <span>
                              <strong>Watchdog expectation:</strong>{" "}
                              {c.workflow.latest_decision.expected_outcome ??
                                c.workflow.latest_decision.reason_label}
                            </span>
                            {c.workflow.next_review_date && (
                              <span className="text-[var(--ink-muted)] shrink-0">
                                Next check: {formatHumanDate(c.workflow.next_review_date, "short")}
                              </span>
                            )}
                          </div>
                        )}

                      {/* Three clearly separated status pills: Priority · Evidence · Human Decision */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <PriorityPill tier={c.priority.tier} />
                        <EvidenceSummaryBadge reading={c.reading} compact />
                        <ReviewStatusBadge status={c.workflow.status} compact />
                      </div>

                      {/* Key figures & expandable "Why is this priority?" */}
                      <div className="pt-2 border-t border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--ink-muted)]">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span>
                            Forested before:{" "}
                            <strong className="text-[var(--ink-primary)]">
                              {c.forest_ha.toFixed(2)} ha
                            </strong>
                          </span>
                          <span>
                            Loss inside:{" "}
                            <strong
                              className={
                                c.lost_ha && c.lost_ha > 0
                                  ? "text-[var(--status-danger)]"
                                  : "text-[var(--ink-primary)]"
                              }
                            >
                              {c.lost_ha !== null ? `${c.lost_ha.toFixed(2)} ha` : "Not measured"}
                            </strong>
                          </span>
                          {c.nearby_lost_ha !== null && c.nearby_lost_ha >= 0.2 && (
                            <span className="text-[#9a4d09]">
                              Nearby change: {c.nearby_lost_ha.toFixed(2)} ha
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedPriorityId(isPriorityOpen ? null : c.id);
                          }}
                          aria-expanded={isPriorityOpen}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--brand-forest)] hover:underline"
                        >
                          <span>Why is this {c.priority.tier.toLowerCase()} priority?</span>
                          {isPriorityOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Expandable Transparent Priority Breakdown */}
                      {isPriorityOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5 text-[13.5px] space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--ink-primary)]">
                              Priority breakdown ({c.priority.score} points)
                            </span>
                            <span className="text-[12px] text-[var(--ink-muted)]">
                              Ordering guide only — not a deforestation probability
                            </span>
                          </div>
                          <ul className="space-y-1 text-[var(--ink-secondary)]">
                            {c.priority.factors.map((f) => (
                              <li key={f.key} className="flex items-center justify-between gap-3">
                                <span>{f.label}</span>
                                <span className="font-mono-tabular font-semibold text-[var(--brand-forest)] shrink-0">
                                  +{f.points}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Right: Sticky Regional Overview Map */}
        <aside
          aria-label="Regional alert map"
          className={`lg:col-span-5 lg:sticky lg:top-20 space-y-2.5 ${
            mobileView === "list" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
              Madre de Dios Region Map
            </h2>
            <span className="text-[12.5px] text-[var(--ink-muted)]">
              Click a dot to preview an alert
            </span>
          </div>
          <div className="h-[520px] lg:h-[calc(100vh-140px)] max-h-[760px]">
            {(isDesktop || mobileView === "map") && (
              <OverviewMap
                cases={filtered}
                selectedId={selectedId}
                onSelect={(id) => setSelectedId(id)}
                onOpenCase={(id) => router.push(wsHref(`/cases/${id}`))}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
