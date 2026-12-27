# TwinCheck

**[Open TwinCheck](https://twincheck-kultzuki.fly.dev/)** · **[Watch the video demo](https://youtu.be/K9OLd-rx0rg)**

[Run locally](#run-locally) · [Deploy on Linux](#deploy-on-linux) · [Explore the interface](#interface-walkthrough)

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
  <em>Watchdog has returned MDD-1245 to the top of the queue. Select an alert to locate it on the Madre de Dios map and inspect its evidence.</em>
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

## Interface walkthrough

### 1. Compare satellite images

Open an alert to see how much of the marked area was forest, how much changed inside the outline, and what changed within 100 m outside it. Drag the divider across the images or choose **Side by side**. Use **Highlight change** to see where the satellite data suggests vegetation loss.

![MDD-0235 in Tambopata National Reserve with the before and after divider, change overlay and dated image timeline](docs/assets/ui_before_after_comparator.png)

### 2. Check a dismissal with Watchdog

When a reviewer dismisses or holds an alert, TwinCheck records what they expect to see next. Advance the historical timeline and choose **Check for new evidence**. Watchdog skips optical views with less than 70% clear coverage. Time alone cannot reopen a case.

**MDD-1245 reopened.** A reviewer dismissed the alert on September 1 because clouds obscured the site. By September 10, two clear observations showed 0.52 ha of vegetation loss inside the outline while nearby forest stayed stable. Watchdog returned the case for human review.

![Watchdog compares the original expectation with new imagery and explains why MDD-1245 returned](docs/assets/ui_watchdog_reopened.png)

**MDD-1741 stayed dismissed.** The October 22 image showed that the alert area still tracked 10 nearby forests, supporting the reviewer's explanation of seasonal change.

![Watchdog reports that the seasonal change explanation still fits the October 22 evidence](docs/assets/ui_watchdog_consistent.png)

### 3. Spatial Twins: Comparing Against Undisturbed Nearby Forests
To avoid mistaking regional dry-season browning for clearing, TwinCheck matches each alert against up to **12 undisturbed nearby forest patches** (300 m–5 km away, matching elevation ±150 m, slope, baseline NDVI, and prior-year seasonal trajectory) evaluated on the **exact same dates**.

<p align="center">
  <img src="docs/assets/ui_spatial_twins.png" alt="Nearby Forest Comparison (Spatial Twins) on MDD-1197" width="100%" />
  <br />
  <em>In MDD-1197, the alert area and nearby forests lost greenness together. Select a numbered forest to compare its images and trend with the alert.</em>
</p>

### 4. Verify review history

TwinCheck links decisions, map notes and Watchdog checks in SQLite using SHA-256 hashes. **Verify review history** checks the saved events. You can also verify an exported JSON report against a separately saved reference.

![Three linked events pass verification for MDD-1245](docs/assets/ui_audit_verified.png)

**Test tamper detection** changes a reviewer's explanation in an in-memory copy. The check identifies the first altered event and leaves the stored history intact.

![The audit check detects a change to event 1 in the demonstration copy](docs/assets/ui_audit_tamper.png)

### 5. Try a guided review and explore the results

Choose **Demo mode** to open a separate workspace. Start the nine-step tour or choose one of six cases. Try Path A to reproduce the reopening above and Path C to see a seasonal dismissal hold. **Reset demo** clears only the demo workspace.

<details>
<summary>View all six demo paths</summary>

<img src="docs/assets/ui_demo_paths.png" alt="Demo paths A–F with the guided tour and reset controls" width="720" />

</details>

**Research &amp; results** explains the 80-case benchmark, compares methods, and shows how long each took to confirm a change.

![Research dashboard comparing reviewer agreement and time to confirmation for three methods](docs/assets/ui_research_results.png)

### 6. Review on a phone

From left to right, the mobile views show a case brief, a Watchdog reopening, and the map note form. Reviewers can place a note at the alert center without drawing on the map.

![Case brief and reopened alert at 390 px, followed by the Save map note form at 360 px](docs/assets/ui_mobile_showcase.png)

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

### Run locally

Use **Node.js 24 or 26** with npm and built-in `node:sqlite`. The repository includes the imagery, map layers and public validation data in `app/public/data/`. The web app needs no Python, satellite credentials or private reviewer files. Install dependencies while online.

From the repository root, run

```bash
cd app
npm ci
npm run build
npm run preflight
npm run start -- --hostname 127.0.0.1
```

Open [the review queue](http://127.0.0.1:3000/) or [the isolated demo](http://127.0.0.1:3000/?workspace=demo). Keep the server running while using the app. By default, reviews are stored in `app/data/twincheck.db` and demo activity in `app/data/twincheck.demo.db`.

For development checks, stop the local server and run these commands from `app/`.

```bash
npx playwright install chromium
npm run typecheck && npm run lint && npm run test:unit && npm run test:e2e
```

### Deploy on Linux

Use one persistent Linux host with Git, Node.js, npm, SSH and systemd user services. TwinCheck uses server-side routes and writable SQLite files. Static hosting or an ephemeral filesystem cannot preserve this workflow. The example keeps the app private because anyone who can reach the review API can submit decisions.

**1. Build as the account that will run TwinCheck.** Keep both databases on persistent local storage outside the checkout. Use separate paths and keep the directory writable for SQLite journal files.

```bash
git clone https://github.com/Kultzuki/TwinCheck.git "$HOME/TwinCheck"
cd "$HOME/TwinCheck/app"
mkdir -p "$HOME/.local/share/twincheck" "$HOME/.config/systemd/user"
export TWINCHECK_DB_PATH="$HOME/.local/share/twincheck/reviews.db"
export TWINCHECK_DEMO_DB_PATH="$HOME/.local/share/twincheck/demo.db"
npm ci --include=dev
npm run build
npm run preflight
```

**2. Start the service.** Continue in the same shell after preflight reports `PREFLIGHT READY`. The shell expands the Node executable, working directory and database paths when it writes the service file.

```bash
cat > "$HOME/.config/systemd/user/twincheck.service" <<EOF
[Unit]
Description=TwinCheck forest alert review

[Service]
WorkingDirectory=$PWD
Environment=NODE_ENV=production
Environment=TWINCHECK_DB_PATH=$TWINCHECK_DB_PATH
Environment=TWINCHECK_DEMO_DB_PATH=$TWINCHECK_DEMO_DB_PATH
ExecStart=$(command -v node) node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now twincheck
systemctl --user status twincheck --no-pager
```

To start at boot and keep running after logout, enable lingering for the service account with `sudo loginctl enable-linger "$USER"`. Check startup errors with `journalctl --user -u twincheck -n 50`.

**3. Connect from your computer.** Replace `user@server` with your SSH login and leave the tunnel open.

```bash
ssh -N -L 3000:127.0.0.1:3000 user@server
```

Open [the demo](http://127.0.0.1:3000/?workspace=demo), save a test decision and confirm it appears in **Review history**. For shared browser access, put an authenticated HTTPS reverse proxy in front of the loopback service and protect both pages and API routes.

**Updates and backups.** Stop the service with `systemctl --user stop twincheck` before copying the entire database directory or rebuilding in place. From `$HOME/TwinCheck/app`, restore the two exports above in a new shell, run `git pull --ff-only`, repeat the install, build and preflight commands, then run `systemctl --user start twincheck`. If the Node executable moves, regenerate the service file and reload systemd.

### Public Data & Evidence Engine Replay (Python 3.12+)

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

### Private Blind-Benchmark Evaluation Workflow (optional, maintainer-only)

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
