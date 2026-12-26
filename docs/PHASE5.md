# Phase 5 — Watchdog & Tamper-Evident Audit Trail

Phase 5 turns TwinCheck's central principle—**"Every dismissal is a prediction that new satellite evidence can prove wrong"**—into a fully working, verifiable system backed by real archived satellite evidence, SQLite transactions, and SHA-256 hash-linked audit trails.

---

## 1. Architecture Summary

### A. Modular Watchdog Rule Engine (`app/src/lib/watchdog.ts`)
- Pure TypeScript engine (`watchdog-rules/1.0`) decoupled from React, SQLite, and Next.js HTTP routes.
- Implements reason-specific rules for all **8 dismissal reasons** and **5 hold reasons** (full matrix in `docs/WATCHDOG_RULES.md`).
- Enforces strict evidence eligibility: `as_of > baseline_as_of`, bounded by `evaluation_as_of`, `clear >= 0.70`, `twins >= 5`, genuinely new radar track passes, zero future-data leakage, and zero reliance on 2026 provider withdrawals.

### B. Tamper-Evident SHA-256 Audit Chain (`app/src/lib/audit-chain.ts`)
- **Chain version:** `twincheck-audit/1.0`, per-case SHA-256 hash chain seeded with `prev_event_hash = "GENESIS"`.
- **Deterministic canonicalization:** Lexicographically sorted object keys at every nesting depth, preserved array order, explicit `null`, `-0` normalized to `0`.
- **Protected fields:** `chain_version`, `event_uuid`, `case_id`, `event_type`, `reviewer_id`, `created_at`, `evidence_as_of`, `decision_action`, `reason_code`, `reason_label`, `note`, `evidence_refs` (including `annotation_sha256:<digest>` commitments for map notes), `annotation_ids`, `expected_outcome`, `watchdog_rule`, `watchdog_payload`, `next_review_date`, and `prev_event_hash` (`event_hash` itself is excluded).
- **Atomic writes & safe migration (`app/src/lib/db.ts`):** All event appends run inside `BEGIN IMMEDIATE` transactions via `insertChainedEventInTx` so concurrent requests cannot fork the chain. Non-destructive schema migration adds `watchdog_payload_json` and enrolls any pre-Phase 5 `NULL`-hash legacy records without deleting data or overwriting any existing populated hashes (recording `legacy_chain_migrated_at` in `schema_meta`).
- **Honest security disclosure:** Described strictly as a **tamper-evident review history**, never "unbreakable" or "blockchain-secured." A local SHA-256 chain detects single-event edits, deletions, and reordering, but cannot prevent someone with full write access from rewriting the entire file—unless the final chain hash and event count are saved separately and compared during verification (supported in both `/api/audit/verify` and the UI).

### C. Server-Authoritative APIs
- `GET /api/cases/[id]/watchdog?as_of=YYYY-MM-DD` — Monitoring state, rule, history, and non-mutating preview.
- `POST /api/cases/[id]/watchdog/check` — Validates `evaluation_as_of`, evaluates real archived artifacts server-side, prevents duplicate reopenings/events idempotently, and appends chained Watchdog/reopening events atomically.
- `GET /api/cases/[id]/audit/verify` — Independently recomputes SHA-256 hashes for stored case history (with optional `expected_final_hash` and `expected_event_count`).
- `POST /api/audit/verify` — Verifies an uploaded JSON export without modifying the database.
- `GET /api/cases/[id]/export` — Updated `twincheck.case_report/2` with `tamper_evident_hash_chain: true`, verification scope, limitations, Watchdog summary, and full hash-linked `review_history`.

### D. Product UI Integration (Phase 4.5 Design System Preserved)
- **Signature Reopened-Alert Experience (`ReopenedAlertBanner.tsx`):** Plain-English `"This alert needs another look"` banner with **What you expected / What changed / Why it returned**, synchronized original-decision vs. triggering-evidence satellite comparison, and direct actions to review new evidence or record a fresh decision.
- **Historical Watchdog Replay (`WatchdogPanel.tsx`):** Clearly labelled as archived Aug–Oct 2025 historical replay (not a live feed), with `"View next satellite observation"`, `"Advance to next usable image"`, and `"Check for new evidence"`.
- **Alerts Queue (`QueueClient.tsx`):** Reopened alerts banner, `Reopened by Watchdog` status filter, `Watchdog monitored` quick filter, and reopened cards prioritized at the top.
- **Audit Verification & Isolated Tamper Demo (`AuditVerifyTool.tsx`):** Embedded in each case's Review History and on `/history`, supporting stored verification, JSON upload verification, optional trusted-reference comparison, and a safe in-memory isolated tamper demonstration that never alters the database.
- **Updated `/how-it-works`, `/validation`, and `PrintReport.tsx`**.

---

## 2. Reproducible Browser Demonstration Guide (3 Minutes)

1. Start TwinCheck locally (`cd app && npm run start`) and open `http://localhost:3000`.
2. Open **`MDD-1245`** (Watchdog headline case).
3. Drag the **"See how this area changed over time"** slider back to **September 1, 2025**. Notice that the later 2026 provider withdrawal update is hidden and evidence reads *"More evidence needed."*
4. Scroll to **Record your decision**, choose **Dismiss this alert** (`Cloud or cloud shadow`), enter a brief note, and click **Save dismissal**.
5. In the **Watchdog monitoring · Historical replay** panel:
   - Click **View next satellite observation (Sep 2)** → **Check for new evidence**: Watchdog notes an early sign (`possible_loss`) that is not yet strong enough to reopen a dismissal.
   - Click **Advance to next usable image (Sep 10)** → **Check for new evidence**: Watchdog **reopens the alert** (ahead of the Sep 15 scheduled check) and displays the **This alert needs another look** comparison banner.
6. Click **All alerts** to confirm `MDD-1245` is surfaced at the top as **Reopened by Watchdog**.
7. Re-open `MDD-1245`, click **Flag for investigation**, and save a fresh human decision.
8. In **Tamper-evident review history**, click **Verify review history** (green *"Review history verified"*), then click **Test tamper detection** (red *"Changes detected"* on an isolated temporary copy, confirming the stored database remains intact).
9. Optionally click **Download JSON report**, open **Review history** (`/history`), and upload the downloaded JSON to verify it independently.

---

## 3. Verification Summary

- **Phase 5 Unit, DB & Audit-Chain Tests (`app/tests/phase5.test.ts`):** 9/9 passed (all isolated temporary SQLite databases).
- **Existing Python Pipeline & Data Tests (`tests/`):** 38/38 passed.
- **TypeScript & ESLint:** 0 errors, 0 warnings.
- **Production Build (`npm run build`):** Succeeded cleanly.
- **Playwright Browser E2E Suite (`app/e2e/`):** 9/9 passed (7 Phase 4.5 regression suites + 2 full Phase 5 Watchdog/audit suites covering `MDD-1245`, `MDD-0093`, desktop/laptop/tablet/mobile viewports, and zero console/page errors).
