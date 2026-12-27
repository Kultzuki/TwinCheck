# TwinCheck

> **Every dismissal is a prediction that new satellite evidence can prove wrong.**

![Offline-First](https://img.shields.io/badge/Offline_Web_App-100%25_Local-164433?style=flat-square)
![Blind Benchmark F1](https://img.shields.io/badge/Blind_Benchmark_F1-90.0%25-164433?style=flat-square)
![Forest Control Flag Rate](https://img.shields.io/badge/Undisturbed_Forest_Flag_Rate-0.42%25_(2%2F480)-2F7A5A?style=flat-square)
![Watchdog Recovery](https://img.shields.io/badge/Watchdog_Recovery-15%2F15_(100%25)_%7C_0_Cloud_Reopens-164433?style=flat-square)
![Automated Tests](https://img.shields.io/badge/Automated_Tests-101_Passing_(53_Pytest_%7C_26_Node_%7C_22_E2E)-1D4ED8?style=flat-square)

TwinCheck is an offline-capable forest-cover alert review workspace, multi-sensor evidence engine, and Watchdog audit system built for Madre de Dios, Peru. It combines public satellite alerts, dated optical and same-track radar imagery, matched undisturbed **Spatial Twins**, and a tamper-evident SHA-256 review trail so conservation teams can triage suspected clearings without falling prey to alert fatigue or silent reversals.

<p align="center">
  <img src="docs/assets/ui_alerts_queue.png" alt="TwinCheck Alerts Queue & Madre de Dios Regional Map" width="100%" />
  <br />
  <em><strong>TwinCheck Alerts Queue &amp; Regional Map</strong> — Transparent urgency ranking separated from scientific certainty, interactive Madre de Dios context layers (parks, rivers, roads), instant search/filters, and an isolated Demonstration Workspace.</em>
</p>

---

## The Problem: Alert Fatigue & Silent Withdrawals

Automated satellite forest-alert systems face two linked failure modes:

- **Alert fatigue:** Clouds, dry-season leaf browning, shifting river sandbars, and already-open farms trigger false alarms that overwhelm review teams.
- **Silent reversals:** When low-confidence alerts are dismissed early—or quietly withdrawn in later upstream alert releases—real clearings can slip through permanently without a mechanism to re-check them as new clear satellite passes arrive.

In Madre de Dios, Peru (Aug–Sep 2025 alerts, comparing the 2025-10-01 and 2026-12-23 Global Nature Watch snapshots), **37.7% of low-confidence alert pixels were later withdrawn, compared with 1.0% of high-confidence pixels**. Independent visual inspection of 29 mostly-withdrawn clusters (≥ 0.5 ha) revealed **6 clusters with visible vegetation loss** across 5 distinct sites—confirming that *"withdrawn"* does not mean *"false alarm."*

<p align="center">
  <img src="docs/assets/chart_withdrawal_problem.png" alt="Silent Alert Withdrawals in Madre de Dios" width="100%" />
</p>

---

## What TwinCheck Does (UI & UX Walkthrough)

### 1. Dated Before-and-After Satellite Comparison & Change Highlighting
Every alert opens directly to a plain-English case brief (with **outline area**, **pre-alert forest**, **inside loss**, and **100 m nearby change** kept strictly separate) and an interactive Before & After Sentinel-2 comparator with slider, side-by-side, single-frame, and cloud-gated change-highlighting overlay modes.

<p align="center">
  <img src="docs/assets/ui_before_after_comparator.png" alt="Before and After Satellite Comparator with Change Highlighting" width="100%" />
  <br />
  <em><strong>MDD-0235 (Tambopata National Reserve)</strong> — Dated Sentinel-2 comparator with non-overlapping caption bar, red alert outline, and cloud-gated change highlighting.</em>
</p>

### 2. Watchdog: Checkable Dismissals & Historical Replay
When a reviewer dismisses or holds an alert, TwinCheck records a structured, checkable expectation (`watchdog-rules/1.0`). As newer archived satellite passes arrive, **Watchdog** skips cloudy passes (`<70%` clear) and elapsed time—only genuine, usable new observations can reopen a case for human reconsideration or confirm that the original expectation holds.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/ui_watchdog_reopened.png" alt="Watchdog Reopened Alert Banner on MDD-1245" width="100%" />
      <br />
      <sub><strong>Reopened when new evidence disagrees (MDD-1245):</strong> Early Sep 1 cloud dismissal reopens automatically on Sep 10 when clear imagery reveals 0.52 ha inside loss (+1.40 ha nearby), contrasting <em>What you expected</em> vs. <em>What changed</em>.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/ui_watchdog_consistent.png" alt="Watchdog Confirms Seasonal Expectation on MDD-1741" width="100%" />
      <br />
      <sub><strong>Confirmed when later clear views agree (MDD-1741):</strong> Seasonal-change dismissal on Sep 27 advances to Oct 22; Watchdog verifies 10 matched nearby forests still track together and keeps the dismissal intact.</sub>
    </td>
  </tr>
</table>

### 3. Spatial Twins: Comparing Against Undisturbed Nearby Forests
To avoid mistaking regional dry-season browning for clearing, TwinCheck matches each alert against up to **12 undisturbed nearby forest patches** (300 m–5 km away, matching elevation ±150 m, slope, baseline NDVI, and prior-year seasonal trajectory) evaluated on the **exact same dates**.

<p align="center">
  <img src="docs/assets/ui_spatial_twins.png" alt="Nearby Forest Comparison (Spatial Twins) on MDD-1197" width="100%" />
  <br />
  <em><strong>Nearby Forest Comparison (MDD-1197)</strong> — Plain-English seasonal takeaway, dated greenness trajectory, visual patch comparison, and expandable scientific matching table.</em>
</p>

### 4. Tamper-Evident SHA-256 Audit Trail & Isolated Tamper Detection
Every decision, map note (including coordinates and text via `annotation_sha256:` content digests), Watchdog check, and reopening is written append-only into SQLite with SHA-256 hash chaining (`twincheck-audit/1.0`). Reviewers can verify stored histories, verify uploaded JSON exports, or run an isolated in-memory tamper demonstration without altering saved records.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/ui_audit_verified.png" alt="Verified SHA-256 Review History" width="100%" />
      <br />
      <sub><strong>Independent Chain Verification:</strong> Recomputes canonical SHA-256 event hashes and map-note content digests, with optional external trusted-reference comparison.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/ui_audit_tamper.png" alt="Isolated Tamper Detection Alert" width="100%" />
      <br />
      <sub><strong>Isolated Tamper Detection:</strong> Alters Event 1 on an in-memory copy to demonstrate immediate hash-mismatch detection while leaving the SQLite database untouched.</sub>
    </td>
  </tr>
</table>

### 5. Isolated Demonstration Workspace, Research Dashboard & Responsive Mobile UX
TwinCheck ships with an isolated **Demonstration Workspace** (`twincheck.demo.db`, guarded by canonical path & device/inode isolation) featuring 6 curated walkthrough paths (A–F), a 9-step interactive guided tour, a dual-audience **Research & Results** dashboard, and full keyboard/mobile support down to `360 px` with zero horizontal overflow.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/ui_demo_paths.png" alt="Curated Demonstration Paths A-F" width="100%" />
      <br />
      <sub><strong>Isolated Demo Workspace &amp; Curated Paths A–F:</strong> Safe sandbox with one-click reset and 9-step guided walkthrough.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/ui_research_results.png" alt="Research and Results Dashboard" width="100%" />
      <br />
      <sub><strong>Research &amp; Results Page (/validation):</strong> Plain-English summary cards, blind benchmark charts, accessible data tables, and complete 80-case public ledger.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/ui_mobile_showcase.png" alt="TwinCheck Responsive Mobile Layouts at 390px and 360px" width="100%" />
  <br />
  <em><strong>Responsive Mobile &amp; Accessible Fallbacks (390 px &amp; 360 px)</strong> — Case brief, Watchdog reopened banner, and keyboard/WebGL-fallback Save Map Note modal with guaranteed interior-point placement preview.</em>
</p>

---

## Spatial Twin Methodology

Real Sentinel-2 NDVI trajectories illustrate how same-date Spatial Twin comparisons cleanly separate true local forest clearing from wider seasonal weather:

<p align="center">
  <img src="docs/assets/chart_spatial_twins_ndvi.png" alt="Real Sentinel-2 NDVI Trajectories: Local Clearing MDD-1245 vs Seasonal Drying MDD-1741" width="100%" />
</p>

- **Matching rules:** 300 m–5 km away, spread by compass direction, matching tree cover, elevation (±150 m), slope, pre-alert greenness, and 2024 seasonal trajectory while excluding alerts, roads, water, fires, and clouds.
- **Strict quality gates:** Optical comparisons require `>=70%` clear pixels over the alert forest AND `>=5` clear matched twins; fewer results in `not_enough_evidence` rather than forcing a guess.
- **Same-track radar:** NASA OPERA RTC-S1 passes are compared relative to the exact same twins strictly within the same orbit track using layover/shadow masks and enforcing production timestamps (`known_at`) for zero future-evidence leakage.
- **Nearby context band:** Adjacent loss within a **100 m circular Euclidean buffer** outside the outline is measured and displayed separately from loss inside the outline.

*Wording note: TwinCheck reports **"suspected clearing, authorisation unknown"** rather than claiming illegality; satellite imagery cannot determine whether clearing was legally permitted.*

---

## System Architecture

```mermaid
flowchart LR
    subgraph Sources["Public Satellite & Context Sources"]
        S1["Global Nature Watch Alerts\n(versioned tiles)"]
        S2["Sentinel-2 L2A\n(Planetary Computer + OmniCloudMask)"]
        S3["NASA OPERA RTC-S1\n(same-track radar + terrain masks)"]
        S4["Copernicus DEM, Hansen GFC,\nJRC Water, FIRMS, OpenStreetMap"]
    end

    subgraph Engine["Python Data & Evidence Pipeline (pipeline/)"]
        P1["10_alerts → 40_shortlist\nSnapshots, context, 29 curated cases"]
        P2["50_stacks → engine.py → 60_evidence\nDated Spatial Twins, optical & radar replay"]
        P3["70_selftest → 95_score\nHeld-out controls & blind 80-case benchmark"]
    end

    subgraph Web["Offline Review App (app/ · Next.js + MapLibre + SQLite)"]
        W1["scripts/prepare_app_data.py\n2,727 offline WebP/PNG assets & GeoJSONs"]
        W2["Review Queue & Investigation Workspace\nBefore/After, Map Notes, Spatial Twins, Timeline"]
        W3["Watchdog Engine (watchdog-rules/1.0)\n13 reason-specific rules + historical replay"]
        W4["Tamper-Evident SQLite Audit Chain\nNormal vs. Demo DB isolation + SHA-256 verify"]
    end

    S1 & S2 & S3 & S4 --> P1 --> P2 --> P3
    P2 & P3 --> W1 --> W2 --> W3 --> W4
```

---

## Scientific Validation & Watchdog Evaluation

### 1. Blind 80-Case Benchmark (Phase 3C) & Held-Out Forest Controls (Phase 2)

<p align="center">
  <img src="docs/assets/chart_validation_benchmark.png" alt="Phase 2 Held-Out Forest Controls and Phase 3C Blind Benchmark" width="100%" />
</p>

#### Held-Out Undisturbed Forest Controls (24 Random Areas, No Tuning)

| Sample | Checkpoint | Total | Supported | Possible | No Loss Seen | Shared Change | Non-forest | Insufficient |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Forest controls | Day 14 | 480 | 0 | 0 | 345 | 43 | 0 | 92 |
| Forest controls | Day 30 | 480 | 1 | 3 | 432 | 41 | 0 | 3 |
| Forest controls | Oct 31 | 480 | **1** | **1** | 450 | 27 | 0 | 1 |
| Provider alerts (high-conf) | Oct 31 | 65 | **57** | 0 | 1 | 0 | 3 | 4 |

By October 31, the engine flagged **2 of 480 forest controls (0.42%)** while supporting **57 of 65 (87.7%)** high-confidence provider alerts.

#### Blind 80-Case Benchmark (54 Definite-Agreement Real Alerts + 10/10 Negative Controls)
- **Full TwinCheck:** `40` correct, `6` different from reviewers, `8` held as `not_enough_evidence` (**90.0% F1**, **87.0% decided accuracy**, **0 reversals**).
- **Basic greenness (NDVI before/after):** `43` correct, `11` different (**82.0% F1**, **79.6% accuracy**, **3 reversals**).
- **Common decided subset (46 cases):** TwinCheck agreed on **40**, Spatial Twins on **39**, and Basic NDVI on **37**.
- **Speed vs. confirmation tradeoff (25 common losses):** Median wait from alert date was **22 days** (TwinCheck) vs. **16 days** (Spatial Twins) and **15 days** (Basic NDVI).
- **Important nuance:** Holding eligible pixels, dates, and gates fixed, twin subtraction alone changed zero final calls on the 54 cases (though it changed earlier calls); final gains reflect the combined multi-sensor + persistence architecture.

---

### 2. Watchdog Historical Replay Performance (Phase 5 & 6.5)

<p align="center">
  <img src="docs/assets/chart_watchdog_replay.png" alt="Watchdog Historical Replay Performance Across 29 Alert Timelines" width="100%" />
</p>

Reproducibly measured via `scripts/evaluate_watchdog.ts` across all 29 archived Madre de Dios timelines (with real SQLite deduplication checks and **2,212 / 2,212** Phase 6.5 regression pairs verified):
- **15 / 15 (100%)** hypothetical early dismissals on `loss_supported` alerts recovered (`6 / 6` demo, `9 / 9` backup), median **9 days** from decision and **0 days** lag once contradictory evidence arrives.
- **0 / 13 (0%)** unchanged, seasonal, cloud, river, or non-forest alerts falsely reopened.
- **0** cloud-only reopenings across all dismissals and holds.
- **0 / 30 (0%)** duplicate reopenings measured directly against an isolated SQLite database via `runAndRecordWatchdogCheck`.
- **25 / 28** hypothetical holds woken when informative new imagery arrived (`3` genuinely inconclusive cases stayed waiting).

---

## Development Status

- [x] **Phases 0–1 — Preflight, Versioned Alert Snapshots & Curation (`pipeline/00_preflight.py`–`40_shortlist.py`):** 8/8 preflight checks, pinned snapshots (`data/alerts/snapshots/*.npz`), context layers, Sentinel-2 series, and 29 curated Madre de Dios cases.
- [x] **Phase 2 — Spatial Twin & Multi-Sensor Evidence Engine (`pipeline/50_stacks.py`–`75_report.py`, `engine.py`):** Dated optical + same-track OPERA radar replay and held-out forest control self-tests.
- [x] **Phase 3 — Blind Dual-Reviewer Benchmark (`pipeline/80_label_select.py`–`95_score.py`):** Frozen evaluation protocol (`docs/PHASE3_RESULTS.md`) + Phase 6.5 full-precision sensitivity check.
- [x] **Phases 4 & 4.5 — Offline Review App & Plain-English UX Overhaul (`scripts/prepare_app_data.py`, `app/`):** Next.js 15, React 19, TypeScript, MapLibre GL JS, Recharts, and `node:sqlite` workspace running 100% offline.
- [x] **Phase 5 — Watchdog & Tamper-Evident Audit Trail (`watchdog.ts`, `audit-chain.ts`, `docs/WATCHDOG_RULES.md`):** 13 reason-specific rules, historical replay controls, reopened before/after banner, and SHA-256 audit chain verification.
- [x] **Phase 6 — Demo Isolation, Guided Tour, Accessibility & Preflight (`docs/PHASE6.md`, `docs/DEMO_GUIDE.md`):** Isolated Normal vs. Demo SQLite databases, 9-step guided tour, keyboard/screen-reader accessibility, and `npm run preflight`.
- [x] **Phase 6.5 — Complete Stabilization & 50-Issue Remediation (`docs/PHASE6_5.md`):** Independently verified and resolved all 50 audit findings (`TC-01`–`TC-50`) across pipeline, engine, Watchdog, DB concurrency/isolation, audit payload verification, mobile layouts, and test portability (**53 pytest + 26 Node unit + 22 Playwright E2E = 101 passing tests**).
- [ ] **Phase 6 Human Usability Testing:** Complete unassisted sessions with 3 external participants using `docs/USABILITY_TEST_GUIDE.md` and record findings in `docs/USABILITY_RESULTS.md`.
- [ ] **Phase 7 — Final Packaging:** Demo video, presentation deck, and final submission checks.

---

## Installation & Execution

TwinCheck separates its workflows into three independent tracks so a fresh public checkout can run the offline web app immediately without private reviewer files:

### 1. Offline Review Web Application (no Python or private files required)

The repository already ships prepared offline imagery, GeoJSONs, and sanitized validation bundles under `app/public/data/`.

```bash
cd app
npm install
npm run build
npm run preflight
npm run start

# Open normal workspace:        http://localhost:3000
# Open isolated demo workspace: http://localhost:3000/?workspace=demo

# Run all automated web checks (typecheck, lint, unit/DB isolation tests, Playwright E2E)
npm run typecheck && npm run lint && npm run test:unit && npm run test:e2e
```

### 2. Public Data & Evidence Engine Replay (Python 3.12+)

```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

**Keyless data & shortlist steps:**

```bash
.venv/bin/python pipeline/00_preflight.py   # verify every source (exit 0 = all pass)
.venv/bin/python pipeline/10_alerts.py      # alert snapshots, withdrawals, clusters
.venv/bin/python pipeline/20_context.py     # fire, water, roads, parks, terrain
.venv/bin/python pipeline/30_evidence.py    # Sentinel-2 time series and visual sheets
.venv/bin/python pipeline/40_shortlist.py   # checks labels, writes shortlist & docs/CASES.md
.venv/bin/python -m pytest -q tests         # run automated test suite (53 tests)
```

**Evidence engine & web asset rebuild (requires NASA Earthdata token at `~/.config/twincheck/earthdata_token` for ASF radar downloads):**

```bash
.venv/bin/python pipeline/50_stacks.py           # downloads/resumes optical & radar stacks
.venv/bin/python pipeline/60_evidence.py         # dated case histories
.venv/bin/python pipeline/70_selftest.py case    # development areas
.venv/bin/python pipeline/70_selftest.py random  # held-out random areas (do not tune on these)
.venv/bin/python pipeline/75_report.py           # validates samples & generates report
.venv/bin/python scripts/prepare_app_data.py     # rebuilds app/public/data/ (preserves public validation.json if private benchmark files are absent)
```

### 3. Private Blind-Benchmark Evaluation Workflow (optional, maintainer-only)

Blind reviewer spreadsheets (`data/labels/reviews/`), blinding keys (`data/labels/key.json`), and private case selections (`data/labels/selection.json`) are intentionally gitignored. To run `87_reviews.py`, `90_benchmark.py`, or `95_score.py`, install the extra evaluation dependencies (`openpyxl`):

```bash
uv pip install --python .venv/bin/python -r requirements-eval.txt
.venv/bin/python pipeline/87_reviews.py
.venv/bin/python pipeline/90_benchmark.py
.venv/bin/python pipeline/95_score.py
```

For live judging preparation, see [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) and [docs/DEMO_CHECKLIST.md](docs/DEMO_CHECKLIST.md). For full Phase 6.5 audit & stabilization verification details, see [docs/PHASE6_5.md](docs/PHASE6_5.md).

---

## Data Sources & Attribution

| Source | Use | Terms / Attribution |
|---|---|---|
| Global Nature Watch integrated alerts | Historical & current alert snapshots | CC BY 4.0 (attribution included; snapshots retained in `data/alerts/snapshots/` for reproducibility) |
| Copernicus Sentinel-2 (Planetary Computer) | Dated optical imagery | Copernicus open data terms |
| Copernicus DEM GLO-30 | Elevation & slope | Copernicus DEM terms |
| NASA OPERA RTC-S1 (ASF) | Same-track radar & terrain masks | NASA Earthdata open access |
| Hansen Global Forest Change 2024 v1.12 | Tree cover & prior loss | Attribution required on release |
| JRC Global Surface Water | Historical water occurrence | Attribution required on release |
| NASA FIRMS | Fire hotspots | NASA open data |
| OpenStreetMap | Rivers, roads, park boundaries | ODbL, © OpenStreetMap contributors |
| OmniCloudMask | Cloud masking | MIT |

## Limitations & Disclosures

- **No field ground truth:** Benchmark labels reflect blind visual interpretation of satellite panels, not field visits or legal records. Imagery cannot show whether clearing was authorised.
- **Desk research only:** User workflow insights are derived from published literature; 3-person live usability sessions are prepared in `docs/USABILITY_TEST_GUIDE.md` and pending execution.
- **Small, clustered sample:** The 80-case benchmark and 24 random control areas are geographically clustered in Madre de Dios, Peru, and nearby patches share imagery.
- **Historical replay constraints:** Replay uses the 2025-10-01 snapshot for outlines and twin screening; daily provider confidence histories and historical road/cadastral maps are unavailable.
- **Pre-alert losses & edge cases:** Cultivated green crops can pass the vegetation baseline gate, and losses occurring before the alert date cannot be independently dated by the current baseline.
- **Tamper-evident, not unbreakable:** A locally stored SHA-256 chain detects edits, deletions, and map-note tampering, but detecting wholesale file replacement requires comparing the final chain reference against a separately saved copy.
- **Private evaluation files excluded:** Blind labelling keys, selections, raw review sheets, large reviewer archives, and local satellite caches are excluded from version control.

## Repository Layout

| Path | Contents |
|---|---|
| `pipeline/` | Ingestion, context, Spatial Twin evidence engine, self-tests, and benchmark scripts |
| `scripts/` | Offline web-asset preparation (`prepare_app_data.py`), Watchdog evaluation, and preflight check |
| `app/` | Next.js + MapLibre + SQLite review workspace (`src/`, `public/data/`, `tests/`, `e2e/`) |
| `tests/` | Automated pytest unit, alignment, anti-leakage, benchmark, and Phase 6.5 regression suites |
| `docs/` | Public case documentation (`CASES.md`), Watchdog rules, demo/usability kits, `PHASE6_5.md`, and `assets/` |
| `data/alerts/snapshots/` | Versioned alert snapshots (`.npz`) preserved for reproducibility |
| `data/engine/` | Dated case replay JSONs, Watchdog eval JSON, and self-test summaries |
| `data/evidence/` | Time series and visual evidence sheets for candidate alerts |
