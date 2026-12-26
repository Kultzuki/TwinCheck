# TwinCheck

A forest-cover alert review workspace and evidence engine designed around a core principle: **every dismissal is a prediction that new satellite evidence can prove wrong.**

TwinCheck combines public satellite alerts, dated optical and radar imagery, spatial twin baselines, and context layers to triage suspected forest-loss clusters and document why each alert is escalated, held, or dismissed.

---

## Problem Statement

Satellite forest-alert systems generate large volumes of alerts, many of which are triggered by clouds, seasonal browning, river dynamics, or already-open land. Reviewers face two connected failure modes:

- **Alert fatigue:** High false-positive rates overwhelm teams, making prioritisation difficult.
- **Silent reversals:** When low-confidence alerts are dismissed or later withdrawn by upstream providers, real clearings can be missed without a mechanism to re-check them as new imagery arrives.

In our Madre de Dios, Peru test region (Aug–Sep 2025 alerts, comparing the 2025-10-01 and 2026-12-23 Global Nature Watch alert snapshots), **37.7% of low-confidence alert pixels were later withdrawn, compared with 1.0% of high-confidence pixels**. Some withdrawn alerts show visible vegetation loss on inspection, confirming that "withdrawn" does not always mean "false alarm."

## Proposed Solution

TwinCheck builds an auditable, evidence-first review pipeline:

1. **Spatial Twin Baseline** — Compare each alert against nearby, undisturbed forest with matching terrain and seasonal behaviour on the *same* date, isolating local change from regional drying or cloud artifacts.
2. **Multi-Sensor Evidence Engine** — Evaluate cloud cover, optical greenness (Sentinel-2), same-track radar (OPERA RTC-S1), fire hotspots, river/water history, and prior forest cover, treating **"insufficient evidence"** as a valid outcome rather than forcing a guess.
3. **Hold & Watchdog Workflow (Planned)** — Dismissals and holds record structured expectations so newly acquired, usable imagery—never another cloudy scene—can reopen them.
4. **Tamper-Evident Audit Trail (Planned)** — Append-only, hash-linked review history with JSON/print export.

*Wording note: TwinCheck reports "suspected clearing, authorisation unknown" rather than claiming illegality; satellite imagery cannot determine whether clearing was legally permitted.*

---

## Architecture

```
Public Data Sources
  ├── Global Nature Watch integrated alerts (versioned tiles)
  ├── Copernicus Sentinel-2 (Planetary Computer)
  ├── NASA OPERA RTC-S1 radar (ASF / Earthdata)
  ├── Copernicus DEM GLO-30 & Hansen GFC 2024 v1.12
  ├── JRC Global Surface Water, NASA FIRMS, OpenStreetMap
  └── OmniCloudMask (cloud detection)
              │
              ▼
    pipeline/10_alerts.py ──► Snapshots, withdrawals, clusters
    pipeline/20_context.py ─► Terrain, water, fire, roads, parks
    pipeline/30_evidence.py ► Sentinel-2 time series & visual sheets
    pipeline/40_shortlist.py► Shortlist & docs/CASES.md
              │
              ▼
    pipeline/50_stacks.py ──► Optical + radar stacks & masks
    pipeline/engine.py ─────► Spatial twin matching & evidence logic
    pipeline/60_evidence.py ► Dated case replays (data/engine/cases/)
    pipeline/70_selftest.py ► Undisturbed-forest & provider-alert tests
    pipeline/75_report.py ──► docs/PHASE2.md
              │
              ▼
    pipeline/90_benchmark.py► Blind benchmark predictions
    pipeline/95_score.py ───► docs/PHASE3.md & docs/PHASE3_RESULTS.md
              │
              ▼
    [Planned] Next.js / MapLibre / SQLite Review App + Watchdog + Audit Log
```

---

## Spatial Twin Methodology

To avoid mistaking seasonal browning or atmospheric haze for forest loss, TwinCheck matches each alert cell against undisturbed reference ("twin") pixels:

- Located 300 m–5 km from the alert and distributed by direction
- Matching tree cover, elevation (±150 m), and similar slope
- Similar earlier greenness and prior-year seasonal trajectory
- Excluding alerts, roads, water, fire hotspots, and cloud cover

At least **5 clear twins** are required for an optical comparison; fewer results in a low-confidence / insufficient-evidence status. Every radar comparison is evaluated relative to the same twins, strictly within the same orbit track, using OPERA layover/shadow masks and enforcing production timestamps so only data available by the review date is used.

## Evidence Engine

- **Replay window:** Madre de Dios, Peru (`[-70.95, -13.30, -69.10, -12.40]`, EPSG:32719). Alerts from Aug–Sep 2025; optical imagery from June–Oct 2025; radar from May–Oct 2025; seasonal reference from 2024.
- **Entry criteria:** At least 3 source alert pixels within a 20 m cell enter the replay.
- **Date fidelity:** Imagery must be acquired and produced on or before each checkpoint date (Day 14, Day 30, Oct 31, 2025).
- **Adjacent change tracking:** Visible loss inside the alert outline is reported separately from loss in the surrounding buffer band.
- **Valid outputs:** `loss supported`, `possible loss`, `no loss seen`, `shared change`, `not forest before`, `not enough evidence`.

---

## Validation Results

Full tables and case ledgers are in [docs/PHASE2.md](docs/PHASE2.md), [docs/PHASE3.md](docs/PHASE3.md), and [docs/PHASE3_RESULTS.md](docs/PHASE3_RESULTS.md).

### 1. Held-Out Undisturbed Forest Controls (Phase 2 — [docs/PHASE2.md](docs/PHASE2.md))

Evaluated without tuning on 24 random held-out areas:

| Sample | Checkpoint | Total | Supported | Possible | No Loss Seen | Shared Change | Nonforest | Insufficient |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Forest controls | Day 14 | 480 | 0 | 0 | 345 | 43 | 0 | 92 |
| Forest controls | Day 30 | 480 | 1 | 3 | 432 | 41 | 0 | 3 |
| Forest controls | Oct 31 | 480 | 1 | 1 | 450 | 27 | 0 | 1 |
| Provider alerts (high-conf) | Oct 31 | 65 | 57 | 0 | 1 | 0 | 3 | 4 |

By October 31, the engine flagged **2 of 480 forest controls (0.42%)**—1 `loss supported` and 1 `possible loss`—while supporting **57 of 65 (87.7%)** high-confidence provider alerts.

### 2. Blind 80-Case Benchmark (Phase 3C — [docs/PHASE3.md](docs/PHASE3.md))

On the **54 real alerts with definite reviewer agreement** (6 unresolved cases remain unscored; all 10 hidden negative controls were correctly negative for all methods):

- **TwinCheck:** 40 correct, 6 different from reviewers, 8 holds (`not enough evidence`).
- **Basic greenness (NDVI before/after):** 43 correct, 11 different.
- **Common decided subset (46 cases):** TwinCheck agreed on **40**, spatial twins on **39**, and basic greenness on **37**. Both TwinCheck and basic made 4 false alarms on this subset; TwinCheck's extra agreement came from finding more losses.
- **Speed vs. confirmation tradeoff:** Across 25 losses caught by all three methods, median wait from alert date was **22 days** (TwinCheck) vs. **15 days** (basic) and **16 days** (twins).
- **Important nuance:** Holding eligible pixels, dates, and gates fixed, twin subtraction alone changed zero final calls on the 54 cases (though it changed earlier calls). The final advantage cannot be attributed to subtraction alone or cleanly separated from radar and persistence in this comparison.

---

## Current Development Status

**Implemented:**
- [x] **Data preflight & ingestion (`pipeline/00_preflight.py`–`40_shortlist.py`):** 8/8 preflight checks passing; versioned alert snapshots (`data/alerts/snapshots/*.npz`), context layers, Sentinel-2 time series, and 29 curated case profiles.
- [x] **Spatial twin & multi-sensor evidence engine (`pipeline/50_stacks.py`–`75_report.py`, `engine.py`):** Dated optical + same-track OPERA radar replay, undisturbed-forest self-tests, and `docs/PHASE2.md` report.
- [x] **Blind benchmark pipeline (`pipeline/80_label_select.py`–`95_score.py`):** Frozen evaluation protocol, scoring scripts, and `docs/PHASE3.md` / `docs/PHASE3_RESULTS.md`.
- [x] **Automated test suite (`tests/`):** Pytest unit and pipeline checks.

**Planned (Not Yet Built):**
- [ ] **Phase 4 — Review Web App:** Next.js, React, MapLibre, and SQLite offline-capable workspace with ranked queue, dated image viewer, annotation drawing, and structured decisions.
- [ ] **Phase 5 — Watchdog & Audit Trail:** Reason-specific reopen rules on new evidence and append-only, hash-linked event export with verification.
- [ ] **Phase 6 — Polish & Usability:** Guided tour, reset sandbox, keyboard navigation, contrast, and responsive layouts.
- [ ] **Phase 7 — Final Packaging:** Final demo video, presentation deck, and deployment checks.

---

## Installation & Execution

Requires Python 3.12+ (recommended via `uv`).

```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

### Keyless data & shortlist steps

```bash
.venv/bin/python pipeline/00_preflight.py   # verify every source (exit 0 = all pass)
.venv/bin/python pipeline/10_alerts.py      # alert snapshots, withdrawals, clusters
.venv/bin/python pipeline/20_context.py     # fire, water, roads, parks, terrain
.venv/bin/python pipeline/30_evidence.py    # Sentinel-2 time series and visual sheets
.venv/bin/python pipeline/40_shortlist.py   # checks labels, writes shortlist & docs/CASES.md
.venv/bin/python -m pytest -q tests         # run automated test suite
```

### Evidence engine replay (requires Earthdata token for ASF radar downloads)

Store your NASA Earthdata token outside this repository at `~/.config/twincheck/earthdata_token`.

```bash
.venv/bin/python pipeline/50_stacks.py           # downloads/resumes optical & radar stacks
.venv/bin/python pipeline/60_evidence.py         # dated case histories
.venv/bin/python pipeline/70_selftest.py case    # development areas
.venv/bin/python pipeline/70_selftest.py random  # held-out random areas (do not tune on these)
.venv/bin/python pipeline/75_report.py           # validates samples & writes docs/PHASE2.md
```

Example case output: [data/engine/cases/MDD-1245.json](data/engine/cases/MDD-1245.json).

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
- **Desk research only:** User workflow insights in [docs/USER_EVIDENCE.md](docs/USER_EVIDENCE.md) are derived from published literature, not direct interviews.
- **Small, clustered sample:** The 80-case benchmark and 24 random control areas are geographically clustered in Madre de Dios, Peru, and nearby patches share imagery.
- **Historical replay constraints:** The replay uses the 2025-10-01 snapshot for outlines and twin screening; daily provider confidence histories and historical road maps are unavailable.
- **Pre-alert losses & edge cases:** Cultivated green crops can pass the vegetation baseline gate, and losses occurring before the alert date cannot be independently dated by the current baseline.
- **Private evaluation files excluded:** Blind labelling keys, selections, raw review sheets, large reviewer archives, and local satellite caches are excluded from version control.

## Repository Layout

| Path | Contents |
|---|---|
| `pipeline/` | Ingestion, context, evidence engine, self-test, and benchmark scripts |
| `tests/` | Automated pytest unit and benchmark checks |
| `docs/` | Public reports (`PHASE0_REPORT.md`, `PHASE2.md`, `PHASE3.md`, `PHASE3_PROTOCOL.md`, `PHASE3_RESULTS.md`, `CASES.md`, `LABELLING_GUIDE.md`, `REVIEW_AGREEMENT.md`, `USER_EVIDENCE.md`) |
| `data/alerts/snapshots/` | Versioned alert snapshots (`.npz`) preserved for reproducibility |
| `data/engine/` | Case replay JSONs and self-test summaries |
| `data/evidence/` | Time series and visual evidence sheets for candidate alerts |
