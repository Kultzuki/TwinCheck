"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCheck2,
  FileWarning,
  ShieldCheck,
  Upload,
} from "lucide-react";
import type { AuditVerificationResult } from "@/lib/audit-chain";
import { WORKSPACE_HEADER, type WorkspaceMode } from "@/lib/workspace";
import { useWorkspace } from "@/components/WorkspaceProvider";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB client-side guard

interface AuditVerifyToolProps {
  /** Optional case ID to enable one-click verification of stored DB history + isolated tamper demo */
  caseId?: string;
  workspace?: WorkspaceMode;
  headingLevel?: "h2" | "h3";
  compact?: boolean;
}

export function AuditVerifyTool({
  caseId,
  workspace = "normal",
  headingLevel = "h3",
  compact = false,
}: AuditVerifyToolProps) {
  const { resetGeneration } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [result, setResult] = useState<AuditVerificationResult | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTech, setShowTech] = useState(false);
  const [showRefInputs, setShowRefInputs] = useState(false);
  const [expectedHash, setExpectedHash] = useState("");
  const [expectedCount, setExpectedCount] = useState("");
  const [copiedRef, setCopiedRef] = useState(false);
  const [tamperDemoNote, setTamperDemoNote] = useState<string | null>(null);

  // Clear stale verification output after demo reset or workspace/case change
  useEffect(() => {
    setResult(null);
    setSourceLabel(null);
    setError(null);
    setTamperDemoNote(null);
  }, [resetGeneration, caseId, workspace]);

  const verifyStoredCase = async (overrideCaseId?: string) => {
    const cid = overrideCaseId ?? caseId;
    if (!cid) return;
    setLoading(true);
    setError(null);
    setTamperDemoNote(null);
    try {
      const qs = new URLSearchParams();
      if (expectedHash.trim()) qs.set("expected_final_hash", expectedHash.trim());
      if (expectedCount.trim()) qs.set("expected_event_count", expectedCount.trim());
      const res = await fetch(
        `/api/cases/${cid}/audit/verify${qs.toString() ? `?${qs.toString()}` : ""}`,
        {
          headers: { [WORKSPACE_HEADER]: workspace },
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification request failed.");
      setResult(data as AuditVerificationResult);
      setSourceLabel(
        workspace === "demo"
          ? `Stored demonstration history for ${cid}`
          : `Stored history for ${cid}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify stored history.");
    } finally {
      setLoading(false);
    }
  };

  const verifyJsonPayload = async (
    exportData: unknown,
    label: string,
    tamperMessage: string | null = null
  ) => {
    setLoading(true);
    setError(null);
    setTamperDemoNote(tamperMessage);
    try {
      const countNum =
        expectedCount.trim() && /^\d+$/.test(expectedCount.trim())
          ? Number(expectedCount.trim())
          : undefined;
      const res = await fetch("/api/audit/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          export_data: exportData,
          expected_final_hash: expectedHash.trim() || undefined,
          expected_event_count: countNum,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed.");
      setResult(data as AuditVerificationResult);
      setSourceLabel(label);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify uploaded file.");
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(
        `The selected file (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 5 MB verification limit. Please upload a TwinCheck JSON case report.`
      );
      setResult(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await verifyJsonPayload(parsed, `Uploaded file: ${file.name}`);
    } catch {
      setError("The selected file is not valid JSON. Please choose a TwinCheck JSON case report.");
      setResult(null);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  /**
   * Isolated temporary tamper demonstration:
   * Fetches the case's exported JSON into browser memory, alters one protected field
   * on an isolated copy (NEVER modifies the database), and verifies the altered copy.
   */
  const runIsolatedTamperDemo = async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const expRes = await fetch(`/api/cases/${caseId}/export`, {
        headers: { [WORKSPACE_HEADER]: workspace },
      });
      if (!expRes.ok) throw new Error("Could not fetch case export for demonstration.");
      const originalExport = (await expRes.json()) as Record<string, unknown>;
      const history = originalExport.review_history as Array<Record<string, unknown>> | undefined;
      if (!Array.isArray(history) || history.length === 0) {
        setError("Record at least one decision or map note before testing tamper detection.");
        setLoading(false);
        return;
      }

      // Deep-clone in browser memory so original export and DB are completely untouched
      const tamperedCopy = JSON.parse(JSON.stringify(originalExport)) as {
        review_history: Array<Record<string, unknown>>;
      };
      const originalNote = String(tamperedCopy.review_history[0]!.note ?? "");
      tamperedCopy.review_history[0]!.note = `${originalNote} [Edited in isolated temporary copy]`;

      await verifyJsonPayload(
        tamperedCopy,
        `Isolated tampered copy of ${caseId} export`,
        "Demonstration only: altered the reviewer explanation on Event 1 inside a temporary in-memory copy. Your stored database history was NOT modified."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run tamper demonstration.");
      setLoading(false);
    }
  };

  const handleCopyReference = async () => {
    if (!result?.final_chain_hash) return;
    const refText = `TwinCheck Audit Reference | Case: ${result.case_id ?? "Unknown"} | Events: ${result.events_checked} | Final SHA-256: ${result.final_chain_hash}`;
    try {
      await navigator.clipboard.writeText(refText);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className={`bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl ${
        compact ? "p-4" : "p-5"
      } space-y-3.5`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {headingLevel === "h2" ? (
            <h2 className="text-[16px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4.5 h-4.5 text-[var(--brand-forest)]" aria-hidden="true" />
              <span>Verify tamper-evident audit trail</span>
            </h2>
          ) : (
            <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4.5 h-4.5 text-[var(--brand-forest)]" aria-hidden="true" />
              <span>Verify tamper-evident audit trail</span>
            </h3>
          )}
          <p className="text-[13px] text-[var(--ink-secondary)] mt-0.5">
            Independently checks that the recorded history passes its integrity check without
            modifying your saved records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {caseId && (
            <button
              type="button"
              onClick={() => verifyStoredCase()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white disabled:opacity-50 transition-colors"
            >
              <FileCheck2 className="w-4 h-4" aria-hidden="true" />
              <span>{loading ? "Verifying..." : "Verify review history"}</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload exported JSON report to verify"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium bg-white border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Upload className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
            <span>Verify exported JSON</span>
          </button>

          {caseId && (
            <button
              type="button"
              onClick={runIsolatedTamperDemo}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-medium bg-white border border-[var(--border-soft)] text-[var(--ink-secondary)] hover:border-[var(--status-warning)] hover:text-[#92400e] transition-colors"
              title="Creates an isolated in-memory copy of this case's export, edits one event, and verifies that the change is caught without modifying the database."
            >
              <FileWarning className="w-4 h-4" aria-hidden="true" />
              <span>Test tamper detection</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Trusted Reference Comparison */}
      <div className="text-[12.5px]">
        <button
          type="button"
          onClick={() => setShowRefInputs((v) => !v)}
          className="inline-flex items-center gap-1 text-[var(--brand-forest)] font-medium hover:underline"
        >
          {showRefInputs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>Compare against a separately saved trusted reference (optional)</span>
        </button>

        {showRefInputs && (
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-white border border-[var(--border-soft)] rounded-xl p-3">
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1">
                Saved final chain reference (SHA-256)
              </label>
              <input
                type="text"
                value={expectedHash}
                onChange={(e) => setExpectedHash(e.target.value)}
                placeholder="Paste 64-character hex reference..."
                className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-[12.5px] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1">
                Expected event count
              </label>
              <input
                type="number"
                min={0}
                value={expectedCount}
                onChange={(e) => setExpectedCount(e.target.value)}
                placeholder="e.g. 4"
                className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-[12.5px]"
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-[13.5px] font-medium"
        >
          {error}
        </div>
      )}

      {tamperDemoNote && (
        <div className="p-3 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[#7c3b07] text-[13px]">
          {tamperDemoNote}
        </div>
      )}

      {result && (
        <div
          role="status"
          className={`rounded-xl border p-4 space-y-2.5 text-[14px] ${
            result.valid
              ? "bg-[var(--status-positive-bg)] border-[var(--status-positive-border)] text-[#14532d]"
              : "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[#7f1d1d]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-[15.5px] inline-flex items-center gap-2">
              {result.valid ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0" />
              )}
              <span>{result.headline}</span>
            </div>
            {sourceLabel && (
              <span className="text-[12px] opacity-80">{sourceLabel}</span>
            )}
          </div>

          <p className="leading-relaxed">{result.summary}</p>

          {result.valid && result.final_chain_hash && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white/75 rounded-lg px-3 py-2 text-[12px] text-[var(--ink-secondary)]">
              <div className="truncate">
                <strong>Final chain reference:</strong>{" "}
                <code className="font-mono-tabular">{result.final_chain_hash.slice(0, 24)}…</code>{" "}
                ({result.events_checked} event{result.events_checked === 1 ? "" : "s"})
              </div>
              <button
                type="button"
                onClick={handleCopyReference}
                className="inline-flex items-center gap-1 font-semibold text-[var(--brand-forest)] hover:underline shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedRef ? "Copied reference" : "Save reference"}</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12.5px]">
            <button
              type="button"
              onClick={() => setShowTech((v) => !v)}
              aria-expanded={showTech}
              className="inline-flex items-center gap-1 font-medium underline"
            >
              {showTech ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{showTech ? "Hide technical details & limitations" : "Show technical details & limitations"}</span>
            </button>
            {tamperDemoNote && caseId && (
              <button
                type="button"
                onClick={() => verifyStoredCase()}
                className="font-semibold underline"
              >
                Re-verify original stored history →
              </button>
            )}
          </div>

          {showTech && (
            <div className="mt-2 pt-2.5 border-t border-current/15 text-[12.5px] space-y-1.5">
              <div>
                <strong>Events checked:</strong> {result.events_checked} ·{" "}
                <strong>Chain format:</strong> {result.chain_version}
                {result.first_failing_event_number
                  ? ` · First failing event: #${result.first_failing_event_number}`
                  : ""}
              </div>
              {result.inconsistency_detail && (
                <div>
                  <strong>Detected issue:</strong> {result.inconsistency_detail}
                </div>
              )}
              {result.annotation_verification && (
                <div>
                  <strong>Map note payloads:</strong> {result.annotation_verification.note}
                </div>
              )}
              <div>
                <strong>Scope:</strong> {result.verification_scope}
              </div>
              <div>
                <strong>What this proves:</strong> {result.what_this_proves}
              </div>
              <div>
                <strong>What this cannot prove:</strong> {result.what_this_cannot_prove}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
