"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  FlaskConical,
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

const STATUS_FILTER_LABELS: Record<string, string> = {
  reopened: "Reopened by Watchdog",
  pending: "Not yet reviewed",
  escalated: "Flagged for investigation",
  hold: "Waiting for more evidence",
  dismissed: "Dismissed",
};

const READING_FILTER_LABELS: Record<string, string> = {
  loss_supported: "Likely forest loss",
  not_enough_evidence: "More evidence needed",
  shared_change: "Similar to nearby forest (seasonal)",
  no_loss_seen: "No loss observed",
  not_forest_before: "Not forest beforehand",
};

export function QueueClient({ workspace = "normal", initialManifest }: QueueClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { startTour, openDemoPaths } = useWorkspace();
  const wsHref = (href: string) => withWorkspaceQuery(href, workspace);
  const cases = initialManifest.cases;

  // Preserve search, filter, and sort state in URL parameters
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") ?? "all");
  const [readingFilter, setReadingFilter] = useState(searchParams.get("evidence") ?? "all");
  const [onlyUrgent, setOnlyUrgent] = useState(searchParams.get("urgent") === "1");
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
    if (onlyUrgent) params.set("urgent", "1");
    if (onlyProtected) params.set("protected", "1");
    if (onlyFeatured) params.set("featured", "1");
    if (onlyMonitored) params.set("monitored", "1");
    if (sortBy !== "priority") params.set("sort", sortBy);
    const qs = params.toString();
    const target = qs ? `/?${qs}` : "/";
    window.history.replaceState(null, "", target);
  }, [workspace, search, statusFilter, readingFilter, onlyUrgent, onlyProtected, onlyFeatured, onlyMonitored, sortBy]);

  const stats = useMemo(() => {
    const pending = cases.filter((c) => c.workflow.status === "pending").length;
    const reopened = cases.filter((c) => c.workflow.status === "reopened").length;
    const urgent = cases.filter((c) => c.priority.tier === "Urgent").length;
    const reviewed = cases.length - pending - reopened;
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
      if (onlyUrgent && c.priority.tier !== "Urgent") return false;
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
  }, [cases, search, statusFilter, readingFilter, onlyUrgent, onlyProtected, onlyFeatured, onlyMonitored, sortBy]);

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
      onlyUrgent ||
      onlyProtected ||
      onlyFeatured ||
      onlyMonitored
  );

  const clearAllFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setReadingFilter("all");
    setOnlyUrgent(false);
    setOnlyProtected(false);
    setOnlyFeatured(false);
    setOnlyMonitored(false);
  };

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
    if (search.trim()) {
      chips.push({
        key: "search",
        label: `Search: “${search.trim()}”`,
        onRemove: () => setSearch(""),
      });
    }
    if (statusFilter !== "all") {
      chips.push({
        key: "status",
        label: `Status: ${STATUS_FILTER_LABELS[statusFilter] ?? statusFilter}`,
        onRemove: () => setStatusFilter("all"),
      });
    }
    if (readingFilter !== "all") {
      chips.push({
        key: "reading",
        label: `Evidence: ${READING_FILTER_LABELS[readingFilter] ?? readingFilter}`,
        onRemove: () => setReadingFilter("all"),
      });
    }
    if (onlyUrgent) {
      chips.push({
        key: "urgent",
        label: "Urgent priority",
        onRemove: () => setOnlyUrgent(false),
      });
    }
    if (onlyProtected) {
      chips.push({
        key: "protected",
        label: "Inside protected areas",
        onRemove: () => setOnlyProtected(false),
      });
    }
    if (onlyMonitored) {
      chips.push({
        key: "monitored",
        label: "Watchdog monitored",
        onRemove: () => setOnlyMonitored(false),
      });
    }
    if (onlyFeatured) {
      chips.push({
        key: "featured",
        label: "10 featured example cases",
        onRemove: () => setOnlyFeatured(false),
      });
    }
    return chips;
  }, [search, statusFilter, readingFilter, onlyUrgent, onlyProtected, onlyMonitored, onlyFeatured]);

  return (
    <div className="max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-4 space-y-3.5">
      {/* Polished Hackathon Demo Hero: compact, cartographic, calm, and grounded in live data */}
      <section
        aria-label="TwinCheck overview"
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#10261d] via-[#153629] to-[#1c4a37] text-[#f2f6f3] border border-[#24513f] shadow-sm p-5 sm:px-6 sm:py-5"
      >
        {/* Subtle cartographic contour & coordinate grid accent (does not compete with real imagery) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 320"
          preserveAspectRatio="xMaxYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
        >
          <defs>
            <pattern id="tc-hero-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="#9bd4ba"
                strokeWidth="0.6"
              />
            </pattern>
          </defs>
          <rect width="800" height="320" fill="url(#tc-hero-grid)" />
          <g fill="none" stroke="#b9e6d0" strokeWidth="1.1">
            <path d="M470,290 C510,230 560,205 630,190 C695,176 740,120 790,60" />
            <path d="M510,310 C550,250 605,222 670,206 C725,192 765,145 810,95" />
            <path d="M555,320 C595,268 648,242 708,225 C750,213 782,175 815,135" />
            <path d="M430,275 C475,205 535,170 615,152 C682,137 725,75 765,10" />
            <circle cx="645" cy="140" r="5" fill="#34d399" stroke="none" />
            <circle cx="645" cy="140" r="14" stroke="#34d399" strokeDasharray="3 3" />
          </g>
        </svg>

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-center">
          {/* Left: Clear headline, purpose, archived note, and primary/secondary actions */}
          <div className="lg:col-span-8 space-y-3 hero-enter">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#a7f3d0]">
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                Madre de Dios, Peru
              </span>
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[#e6f4ec] font-medium"
                title="All satellite imagery and alerts are stored locally from August to October 2025 rather than a live feed."
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" aria-hidden="true" />
                Archived Aug–Oct 2025 dataset · not a live feed
              </span>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-tight text-white leading-[1.15]">
                Review forest alerts with dated satellite evidence.
              </h1>
              <p className="text-[14.5px] text-[#d4e8de] leading-relaxed max-w-2xl">
                Verify suspected clearings using before-and-after imagery and matched nearby forest
                comparisons—then let Watchdog re-check dismissals whenever new clear satellite
                passes arrive.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              {mostUrgentNext && (
                <Link
                  href={wsHref(`/cases/${mostUrgentNext.id}`)}
                  className="tc-btn-press inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-[14px] font-semibold bg-white text-[#122b21] hover:bg-[#e6f2ec] shadow-xs min-h-[42px]"
                >
                  <span>Start reviewing</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              )}

              <button
                type="button"
                onClick={openDemoPaths}
                className="tc-btn-press inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[14px] font-semibold bg-[#1d4e3a] hover:bg-[#246148] text-white border border-[#3a7c60] min-h-[42px]"
              >
                <FlaskConical className="w-4 h-4 text-[#fbbf24]" aria-hidden="true" />
                <span>Explore demo</span>
              </button>

              <button
                type="button"
                onClick={startTour}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-medium text-[#cbe0d5] hover:text-white hover:bg-white/10 transition-colors"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Guided tour</span>
              </button>

              <Link
                href={wsHref("/how-it-works")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-medium text-[#cbe0d5] hover:text-white hover:bg-white/10 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>How it works</span>
              </Link>
            </div>
          </div>

          {/* Right: Compact live summary metrics (never hardcoded; preserves existing filter actions) */}
          <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2 hero-enter-delay">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")}
              aria-pressed={statusFilter === "pending"}
              className={`text-left rounded-xl px-3.5 py-2.5 border transition-colors ${
                statusFilter === "pending"
                  ? "bg-white/20 border-[#6ee7b7]"
                  : "bg-white/8 border-white/15 hover:bg-white/14"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#d4e8de]">
                  Alerts needing review
                </span>
                <span className="font-mono-tabular text-[20px] font-semibold text-white leading-none">
                  {stats.pending}
                </span>
              </div>
              <div className="text-[11.5px] text-[#b4d1c3] mt-0.5">
                of {cases.length} archived alerts
                {statusFilter === "pending" ? " · filter active" : ""}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSortBy("priority");
                setOnlyUrgent((active) => !active);
              }}
              aria-pressed={onlyUrgent}
              className={`text-left rounded-xl px-3.5 py-2.5 border transition-colors ${
                onlyUrgent
                  ? "bg-[#7f1d1d]/45 border-[#fda4af]"
                  : "bg-white/8 border-white/15 hover:bg-white/14"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#d4e8de]">
                  Urgent alerts
                </span>
                <span className="font-mono-tabular text-[20px] font-semibold text-[#fda4af] leading-none">
                  {stats.urgent}
                </span>
              </div>
              <div className="text-[11.5px] text-[#b4d1c3] mt-0.5">
                {onlyUrgent
                  ? "Showing urgent priority only"
                  : "Filter by urgent priority"}
              </div>
            </button>

            <Link
              href={wsHref("/history")}
              className="text-left rounded-xl px-3.5 py-2.5 border bg-white/8 border-white/15 hover:bg-white/14 transition-colors block"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#d4e8de]">
                  Flagged, on hold or dismissed
                </span>
                <span className="font-mono-tabular text-[20px] font-semibold text-[#6ee7b7] leading-none">
                  {stats.reviewed}
                </span>
              </div>
              <div className="text-[11.5px] text-[#b4d1c3] mt-0.5 truncate">
                {stats.escalated} flagged · {stats.hold} hold · {stats.dismissed} dismissed
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Reopened-by-Watchdog Alert Banner & Progressive Disclosure Bar */}
      <div className="space-y-2.5">
          {stats.reopened > 0 && (
            <div
              role="status"
              className="bg-[#fffbeb] border-2 border-[#f59e0b] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-[#78350f]">
                <RotateCcw className="w-5 h-5 text-[#b45309] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-[13.5px]">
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
                className="px-3.5 py-1.5 rounded-xl text-[13px] font-semibold bg-[#92400e] hover:bg-[#78350f] text-white shrink-0 transition-colors"
              >
                {statusFilter === "reopened" ? "Show all alerts" : "Show reopened alerts"}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px]">
            <button
              type="button"
              onClick={() => setShowBreakdown((v) => !v)}
              aria-expanded={showBreakdown}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--brand-forest)] hover:underline py-0.5"
            >
              {showBreakdown ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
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
                className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] py-0.5"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Welcome guide</span>
              </button>
            )}
          </div>

          {showBreakdown && (
            <div className="tc-panel-enter tc-card p-4 space-y-4 text-[14px]">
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
      </div>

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
      <section
        aria-label="Search and filter alerts"
        className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5 shadow-2xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-shortcut-search="true"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by reserve, location, or alert ID (press / to focus)..."
              aria-label="Search alerts"
              className={`w-full pl-10 py-2 text-[14px] bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl focus:bg-white focus:border-[var(--brand-forest)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-forest-mid)] focus-visible:ring-offset-1 ${
                search ? "pr-9" : "pr-4"
              }`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search text"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 xl:flex xl:flex-nowrap items-center gap-2 max-w-full">
            <div className="hidden xl:inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ink-muted)] mr-0.5 shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Filters</span>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by review status"
              className={`w-full xl:w-auto text-[13.5px] border rounded-xl px-3 py-2 text-[var(--ink-primary)] max-w-full transition-colors ${
                statusFilter !== "all"
                  ? "bg-[var(--bg-sage)] border-[var(--brand-forest)] font-medium"
                  : "bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
              }`}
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
              className={`w-full xl:w-auto text-[13.5px] border rounded-xl px-3 py-2 text-[var(--ink-primary)] max-w-full transition-colors ${
                readingFilter !== "all"
                  ? "bg-[var(--bg-sage)] border-[var(--brand-forest)] font-medium"
                  : "bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
              }`}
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
              className="w-full xl:w-auto text-[13.5px] bg-[var(--bg-page)] border border-[var(--border-soft)] hover:border-[var(--border-strong)] rounded-xl px-3 py-2 text-[var(--ink-primary)] max-w-full transition-colors"
            >
              <option value="priority">Sort: Most urgent first</option>
              <option value="lost_ha">Sort: Largest forest loss</option>
              <option value="first_date">Sort: Most recent alert date</option>
              <option value="id">Sort: Alert ID</option>
            </select>
          </div>
        </div>

        {/* Quick Toggle Filters & Result Count */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyProtected((v) => !v)}
              aria-pressed={onlyProtected}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-colors ${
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
              aria-pressed={onlyMonitored}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-colors ${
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
              aria-pressed={onlyFeatured}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-colors ${
                onlyFeatured
                  ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                  : "bg-[var(--bg-page)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span>10 featured example cases</span>
            </button>
          </div>

          <div className="flex items-center justify-between w-full sm:w-auto gap-3">
            <span aria-live="polite" className="text-[13px] text-[var(--ink-secondary)]">
              Showing <strong className="font-mono-tabular text-[var(--ink-primary)]">{filtered.length}</strong> of{" "}
              <span className="font-mono-tabular">{cases.length}</span> alerts
            </span>

            {/* Mobile List / Map toggle */}
            <div className="inline-flex lg:hidden rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page)] p-0.5 text-[13px]">
              <button
                type="button"
                onClick={() => setMobileView("list")}
                aria-pressed={mobileView === "list"}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium ${
                  mobileView === "list"
                    ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileView("map")}
                aria-pressed={mobileView === "map"}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium ${
                  mobileView === "map"
                    ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Map</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Filter Summary Chips (makes applied filters unmistakable and individually removable) */}
        {hasActiveFilters && (
          <div
            role="region"
            aria-label="Active filters"
            className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border-soft)] text-[12.5px]"
          >
            <span className="text-[var(--ink-muted)] font-medium mr-1">Active:</span>
            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-sage)] border border-[#c6ded1] text-[var(--brand-forest)] font-medium hover:bg-[#d8ebe1] transition-colors"
                aria-label={`Remove filter ${chip.label}`}
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3 shrink-0" aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[var(--status-danger)] font-semibold hover:bg-[var(--status-danger-bg)] transition-colors ml-auto sm:ml-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear all filters</span>
            </button>
          </div>
        )}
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
                  data-selected={isSelected ? "true" : undefined}
                  onClick={() => setSelectedId(c.id)}
                  className={`tc-card-interactive bg-[var(--bg-surface)] rounded-2xl p-4 sm:p-4.5 border border-l-4 cursor-pointer ${
                    c.workflow.status === "reopened"
                      ? "border-[#f59e0b] border-l-[#f59e0b] bg-[#fffdf5] ring-1 ring-[#f59e0b]/30"
                      : isSelected
                      ? "border-[var(--brand-forest)] border-l-[var(--brand-forest)] ring-1 ring-[var(--brand-forest)]/20"
                      : c.priority.tier === "Urgent"
                      ? "border-[var(--border-soft)] border-l-[#be123c] hover:border-[var(--border-strong)] hover:border-l-[#be123c]"
                      : "border-[var(--border-soft)] border-l-[var(--border-soft)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-4">
                    {/* Crisp Satellite Preview */}
                    <img
                      src={c.thumb}
                      alt={`Latest clear satellite image for ${c.id}`}
                      className="w-full sm:w-24 h-32 sm:h-24 rounded-xl object-cover border border-[var(--border-soft)] shrink-0 bg-[#101c18]"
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
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                            Priority
                          </span>
                          <PriorityPill tier={c.priority.tier} />
                        </div>
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                            Evidence
                          </span>
                          <EvidenceSummaryBadge reading={c.reading} compact />
                        </div>
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                            Status
                          </span>
                          <ReviewStatusBadge status={c.workflow.status} compact />
                        </div>
                      </div>

                      {/* Key figures & expandable "Why is this priority?" */}
                      <div className="pt-2 border-t border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--ink-muted)]">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span>
                            Forested before:{" "}
                            <strong className="font-mono-tabular text-[var(--ink-primary)]">
                              {c.forest_ha.toFixed(2)} ha
                            </strong>
                          </span>
                          <span>
                            Loss inside:{" "}
                            <strong
                              className={`font-mono-tabular ${
                                c.lost_ha && c.lost_ha > 0
                                  ? "text-[var(--status-danger)]"
                                  : "text-[var(--ink-primary)]"
                              }`}
                            >
                              {c.lost_ha !== null ? `${c.lost_ha.toFixed(2)} ha` : "Not measured"}
                            </strong>
                          </span>
                          {c.nearby_lost_ha !== null && c.nearby_lost_ha >= 0.2 && (
                            <span className="text-[#9a4d09] font-mono-tabular">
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
