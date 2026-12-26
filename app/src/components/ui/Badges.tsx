import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudFog,
  EyeOff,
  Flag,
  HelpCircle,
  PauseCircle,
  RotateCcw,
  Trees,
  XCircle,
} from "lucide-react";
import type { EngineReading, WorkflowStatus } from "@/lib/types";
import { PLAIN_PRIORITY_TIER, PLAIN_READING, PLAIN_WORKFLOW_STATUS } from "@/lib/plain-language";

export function EvidenceSummaryBadge({
  reading,
  compact = false,
}: {
  reading: EngineReading;
  compact?: boolean;
}) {
  const meta = PLAIN_READING[reading];
  const styles: Record<typeof meta.tone, string> = {
    danger: "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
    warning: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
    info: "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
    positive: "bg-[var(--status-positive-bg)] text-[var(--status-positive)] border-[var(--status-positive-border)]",
    neutral: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral)] border-[var(--status-neutral-border)]",
  };
  const Icon =
    reading === "loss_supported"
      ? AlertTriangle
      : reading === "possible_loss"
      ? CloudFog
      : reading === "not_enough_evidence"
      ? HelpCircle
      : reading === "no_loss_seen"
      ? CheckCircle2
      : reading === "shared_change"
      ? Trees
      : EyeOff;

  return (
    <span
      className={`inline-flex items-center gap-1.5 border rounded-full px-2.5 py-0.5 font-medium whitespace-nowrap ${
        compact ? "text-[12.5px]" : "text-[13px]"
      } ${styles[meta.tone]}`}
      title={meta.summary}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export function ReviewStatusBadge({
  status,
  compact = false,
}: {
  status: WorkflowStatus;
  compact?: boolean;
}) {
  const meta = PLAIN_WORKFLOW_STATUS[status];
  const cfg: Record<WorkflowStatus, { cls: string; icon: typeof Clock }> = {
    pending: {
      cls: "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-strong)]",
      icon: Clock,
    },
    escalated: {
      cls: "bg-[var(--status-danger)] text-white border-[var(--status-danger)]",
      icon: Flag,
    },
    hold: {
      cls: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[#e5a93c]",
      icon: PauseCircle,
    },
    dismissed: {
      cls: "bg-[#e5e9e6] text-[#283630] border-[#b8c2bc]",
      icon: XCircle,
    },
    reopened: {
      cls: "bg-[#fef3c7] text-[#92400e] border-[#f59e0b]",
      icon: RotateCcw,
    },
  };
  const Icon = cfg[status].icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 border rounded-full px-2.5 py-0.5 font-semibold whitespace-nowrap ${
        compact ? "text-[12.5px]" : "text-[13px]"
      } ${cfg[status].cls}`}
      title={meta.description}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export function PriorityPill({
  tier,
}: {
  tier: "Urgent" | "High" | "Standard" | "Low";
}) {
  const meta = PLAIN_PRIORITY_TIER[tier];
  const cls =
    tier === "Urgent"
      ? "bg-[#fff1f2] text-[#9f1239] border-[#fda4af]"
      : tier === "High"
      ? "bg-[#fff7ed] text-[#9a3412] border-[#fdba74]"
      : tier === "Standard"
      ? "bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]"
      : "bg-[#f3f4f6] text-[#4b5563] border-[#d1d5db]";

  return (
    <span
      className={`inline-flex items-center border rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold whitespace-nowrap ${cls}`}
      title={meta.hint}
    >
      {meta.label}
    </span>
  );
}
