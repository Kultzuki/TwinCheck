# Phase 6 — Product Polish, Usability, Accessibility, Reliability & Demonstration Readiness

Phase 6 refines TwinCheck into a reliable, accessible, demonstration-ready conservation workspace while preserving the Phase 4.5 visual identity (`#F7F6F2` warm ivory, `#164433` deep canopy green, plain-English progressive disclosure) and all Phase 3 / Phase 5 scientific and audit guarantees.

---

## 1. Phase 6A — Product & UX Audit Findings Fixed

| Priority | Problem Found in Baseline Audit | Fix Implemented |
|---|---|---|
| **P0** | Historical replay leakage in Nearby Forests (`TwinExplorer`) & `CaseMap`: viewing an earlier historical date still rendered final Oct 25 post-alert comparison thumbnails and final `latest_change` values. | Guarded `TwinExplorer` post-alert crops against `activeStep.as_of < wide_post_date` ("Future view hidden"), computed per-twin changes strictly from `t.series` up to `activeStep.as_of`, and applied the same date-bounded calculation to `CaseMap` twin overlays. |
| **P0** | No isolated demonstration database or safe reset; live demos wrote directly into `twincheck.db`. | Implemented server-validated dual-workspace isolation (`twincheck.db` vs. `twincheck.demo.db`) with atomic demo-only reset (`POST /api/demo/reset`). |
| **P1** | Above-the-fold crowding at `1366 × 768` (realistic demo laptop): alert cards and regional map were pushed below the fold on Home, and a two-row comparator toolbar left only a sliver of Before/After imagery visible on case pages. | Tightened vertical rhythm in `QueueClient` and `WorkspaceClient` and streamlined `ImageComparator` controls into a single crisp row on desktop so the alert list/map and Before/After imagery appear immediately above the fold at `1366 × 768`. |
| **P1** | No optional first-visit introduction or interactive guided walkthrough. | Built a non-blocking inline welcome introduction (`FirstVisitIntro.tsx`) and a 9-step interactive walkthrough (`GuidedTour.tsx`) running safely inside the isolated Demonstration Workspace, restartable from `/how-it-works`. |
| **P1** | Keyboard & WCAG 2.2 AA gaps: pointer-only map annotation drawing, missing tabular chart alternatives, icon-only mobile controls missing `aria-label`, duplicate hidden `<h1>` in `PrintReport`, skipped `h1 → h3` on `/history`, and compact controls under 24×24 px. | Added keyboard-only map annotation option (`Place note at alert center`), tabular chart views in `TwinExplorer` and `ValidationClient`, global shortcuts (`/` search, `?` help with disable toggle, `Escape`, timeline/slider arrows), focus-trapped accessible dialogs, single `<h1>` per page, continuous heading levels, and ≥32 px interactive controls. |
| **P1** | Missing failure-recovery paths for WebGL/map errors, missing satellite assets, invalid case IDs, and unsaved drafts. | Added WebGL/map fallbacks in `CaseMap` and `OverviewMap`, SSR-safe broken-image detection + honest recovery in `ImageComparator`, custom `not-found.tsx` and `error.tsx`, client-side 5 MB upload guard in `AuditVerifyTool`, and `beforeunload` protection for unsaved notes. |
| **P2** | Duplicate review status badges in case header & awkward `"in Forest area, Madre de Dios"` phrasing; mobile `390px` horizontal overflow in Demo bar and filter selects. | Removed duplicate header pill, polished `formatPlaceName`, fixed flexbox wrapping on `DemoWorkspaceBar` and mobile filter dropdowns, and verified zero horizontal overflow down to `360 × 800`. |

---

## 2. Isolated Demonstration Workspace & Safe Reset

- **Separate SQLite databases:**
  - Normal workspace (`normal`): `app/data/twincheck.db` (overridable via `TWINCHECK_DB_PATH`).
  - Demonstration workspace (`demo`): `app/data/twincheck.demo.db` (overridable via `TWINCHECK_DEMO_DB_PATH`).
  - Hard guard in `resolveDbPath()` guarantees the demo path can **never** equal the normal path even if environment variables collide.
- **Per-tab isolation (concurrent tab safety):** Workspace mode is carried per tab via `?workspace=demo` URL parameter and validated on every API route via `x-twincheck-workspace` header / query check (`resolveWorkspaceFromRequest`). Unknown or conflicting values return HTTP `400`.
- **Safe demo-only reset (`POST /api/demo/reset`):**
  - Strictly hardcoded to the `"demo"` database; returns HTTP `403` if called with `x-twincheck-workspace: normal`.
  - Runs inside `BEGIN IMMEDIATE` SQLite transaction (rolls back on failure so existing data is preserved).
  - UI confirmation dialog (`DemoResetModal.tsx`) fetches live counts from `GET /api/demo/status` before clearing and explicitly states that normal review records are untouched.
- **Curated Demonstration Paths A–F (`DemoPathsModal.tsx` & `app/src/lib/demo-paths.ts`):**
  - **Path A (`MDD-1245`):** The Wrong Dismissal (Watchdog headline).
  - **Path B (`MDD-3087`):** The Cloud False Positive (expectation supported, no reopening).
  - **Path C (`MDD-1197`):** The Seasonal Change (Spatial Twins).
  - **Path D (`MDD-0235`):** The Real Escalation & Map Note inside Tambopata National Reserve.
  - **Path E (`MDD-0093`):** Hold vs. Dismissal (Aug 31 hold wake-up vs. Sep 10 dismissal reopen).
  - **Path F (`MDD-1245` / `/history`):** SHA-256 Audit Integrity & Isolated Tamper Detection.

---

## 3. First-Time Experience & 9-Step Interactive Guided Tour

- **Non-blocking Welcome Introduction (`FirstVisitIntro.tsx`):** Shown inline on first visit to `/` (explaining what TwinCheck does, why alerts mislead, how to investigate, and how dismissed cases can return) with **Start guided investigation**, **Explore alerts**, and **Skip introduction**. Dismissal is persisted in `localStorage` (`twincheck_welcome_seen_v6`) and can be replayed anytime from **How it works** or **Show welcome introduction**.
- **9-Step Guided Tour (`GuidedTour.tsx`):** Walks through (1) Alert queue → (2) Open `MDD-1245` as of Sept 1 → (3) Compare dated imagery → (4) Examine nearby forests → (5) Understand evidence checks → (6) Record decision & expectation → (7) Advance timeline → (8) Observe Watchdog → (9) Verify review history. Runs exclusively in `?workspace=demo`, supports Next/Previous/Skip/Escape, respects `prefers-reduced-motion`, and never leaks future outcomes during early historical steps.

---

## 4. Keyboard Workflow & Accessibility

| Key | Action |
|---|---|
| `/` | Focus alert search on the Alerts page (paused while typing in any form field) |
| `?` | Open or close the Keyboard Shortcuts & Accessibility dialog (can disable single-key shortcuts here) |
| `←` / `→` | Move the Before & After comparison divider (plus `Home`, `End`, `PageUp`, `PageDown`) or step dates in the timeline filmstrip |
| `Esc` | Close modal dialogs, map menus, expanded satellite viewer, guided tour, or cancel active drawing |
| `Tab` / `Shift+Tab` | Logical focus traversal with visible focus rings and focus trapping/restoration inside modal dialogs |

- **Non-mouse annotation creation:** `Explore on Map & Draw Notes → Mark on map → Place note at alert center (no mouse needed)` creates a valid WGS84 point annotation using the keyboard alone.
- **Chart data tables:** Both the `TwinExplorer` greenness chart and the `ValidationClient` benchmark bar chart provide accessible tabular data views.
- **Colour-independent communication:** Priority, evidence readings, and review status always pair distinct icons and text labels with colour.

---

## 5. Offline Reliability, Preflight & Usability Kit

- **Offline Preflight Command:** Run `cd app && npm run preflight` (`scripts/demo_preflight.mjs`) before any demonstration to verify Node/SQLite, production Next.js build, all 29 cases and **2,756 referenced local satellite images**, context GeoJSONs, local `@fontsource` fonts, and SQLite workspace isolation.
- **Demonstration Guides:** [`docs/DEMO_GUIDE.md`](DEMO_GUIDE.md) (3-minute headline + 90-second fallback) and [`docs/DEMO_CHECKLIST.md`](DEMO_CHECKLIST.md).
- **Real-User Usability Testing Kit:** [`docs/USABILITY_TEST_GUIDE.md`](USABILITY_TEST_GUIDE.md), [`docs/USABILITY_TASKS.md`](USABILITY_TASKS.md), [`docs/USABILITY_FEEDBACK_TEMPLATE.md`](USABILITY_FEEDBACK_TEMPLATE.md), and [`docs/USABILITY_RESULTS.md`](USABILITY_RESULTS.md) (raw participant notes excluded from Git via `docs/usability_raw/`).
