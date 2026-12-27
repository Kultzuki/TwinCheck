# Phase 6 — Verification Results, Performance & Known Limitations

Updated: 2026-12-27.

---

## 1. Automated Quality Assurance Summary

| Check | Command | Result |
|---|---|---|
| Python pipeline, data & benchmark tests | `.venv/bin/python -m pytest -q tests` | **38 / 38 passed** |
| TypeScript strict typecheck | `cd app && npm run typecheck` | **0 errors** |
| ESLint check | `cd app && npm run lint` | **0 errors, 0 warnings** |
| Production Next.js build | `cd app && npm run build` | **Succeeded** (First Load JS shared: 103 kB) |
| Offline & demo preflight check | `cd app && npm run preflight` | **PREFLIGHT READY** (0 failures, 0 warnings; **2,756** satellite images verified on disk) |
| Node unit, Watchdog, audit & workspace isolation tests | `cd app && npm run test:unit` | **12 / 12 passed** (9 Phase 5 + 3 Phase 6 isolation/reset tests) |
| Playwright browser E2E suite (production server, isolated DBs) | `cd app && npm run test:e2e` | **15 / 15 passed** (7 Phase 4.5 + 2 Phase 5 + 6 Phase 6 suites) |

---

## 2. Offline Production & Performance Measurements

Measured against the local Next.js production server (`next start`, zero external network requests permitted):

| Route | Cold Load Time (Local) | Local Requests | Total Local Transfer | External Requests | Console / Page Errors |
|---|---:|---:|---:|---:|---:|
| `/` (Alerts Home) | ~1.06 s | 45 | ~4.15 MB (incl. regional GeoJSON layers) | **0** | **0** |
| `/cases/MDD-1245` | ~0.62 s | 55 | ~2.53 MB | **0** | **0** |
| `/cases/MDD-0235` | ~0.60 s | 55 | ~2.52 MB | **0** | **0** |
| `/cases/MDD-3087` | ~0.60 s | 54 | ~2.46 MB | **0** | **0** |
| `/history` | ~0.55 s | 23 | ~0.56 MB | **0** | **0** |
| `/how-it-works` | ~0.52 s | 24 | ~0.58 MB | **0** | **0** |
| `/validation` | ~0.56 s | 25 | ~0.72 MB | **0** | **0** |

**Optimisations applied in Phase 6:**
- Adjacent observation image preloading in `ImageComparator` for instant date switching.
- Mobile lazy-mounting of `OverviewMap` (does not initialize MapLibre WebGL on mobile while viewing the alert list until the user taps the Map tab).
- Lazy loading on all case card thumbnails and twin comparison crops.
- Verified strict offline operation via Playwright route blocking on direct navigation and browser refresh (`0` external requests).

---

## 3. Responsive, Accessibility & Visual Verification

- **Viewports verified with zero horizontal overflow (`scrollWidth <= innerWidth + 2`):**
  - Desktop: `1920 × 1080`, `1440 × 900`
  - Laptop (hackathon target): `1366 × 768`, `1280 × 720`
  - Tablet: `834 × 1112`
  - Mobile: `390 × 844`, `360 × 800`
- **Before-and-after visual inspection completed** on `1366 × 768` laptop, `1440 × 900` desktop, `834 × 1112` tablet, and `390 × 844` mobile screenshots:
  - At `1366 × 768`, the Alerts Home page now reveals the first prioritized alert card (`MDD-0235`) and Madre de Dios Region Map above the fold even while the Demo Workspace bar is active.
  - At `1366 × 768`, `ImageComparator` toolbar controls fit cleanly on a single row and the Before/After satellite imagery is prominently visible on initial load.
- **Accessibility checks verified:**
  - Single `<h1>` and continuous heading levels verified on all 5 application routes (`/`, `/cases/[id]`, `/history`, `/how-it-works`, `/validation`).
  - Focus-trapped modal dialogs with `Escape` close and focus restoration (`AccessibleModal`).
  - Keyboard shortcuts (`/` search, `?` help with toggle to disable single-key shortcuts, `←`/`→`/`Home`/`End`/`PageUp`/`PageDown` on Before/After slider, `←`/`→` on timeline filmstrip).
  - Non-mouse annotation creation (`Place note at alert center`) verified end-to-end.
  - Accessible tabular alternatives verified for both Recharts charts (`TwinExplorer` and `ValidationClient`).
  - *Honest disclosure:* Automated tests and manual keyboard/visual inspections do not constitute formal third-party WCAG 2.2 AA certification or full screen-reader testing with JAWS/NVDA/VoiceOver.

---

## 4. Human Usability Testing Status

- **Status: PENDING (Not Yet Conducted).**
- Complete participant and observer materials are ready in `docs/USABILITY_TEST_GUIDE.md`, `docs/USABILITY_TASKS.md`, `docs/USABILITY_FEEDBACK_TEMPLATE.md`, and `docs/USABILITY_RESULTS.md`.
- No participants, timing measurements, or quotes have been fabricated. Full Phase 6 sign-off awaits genuine sessions with **3 people unfamiliar with TwinCheck**.

---

## 5. Remaining Known Limitations

1. **Archived replay, not a live feed:** Satellite imagery and alerts cover Madre de Dios, Peru from August–October 2025 and require the local Next.js server (`npm run start`) for API/SQLite features.
2. **No formal assistive-technology audit:** Screen-reader speech verification (VoiceOver / NVDA) has not been formally conducted with assistive-technology users.
3. **Browser engine coverage:** Automated Playwright E2E tests ran on Chromium; cross-browser verification in Safari/Firefox is recommended if presenting on those browsers.
4. **Scientific & legal scope preserved:** Imagery cannot determine legal authorisation or farm parcel boundaries; Watchdog evaluation (`docs/PHASE5_RESULTS.md`) reflects hypothetical prospective baselines rather than genuine historical human review logs.
5. **Human usability testing pending:** Three unfamiliar real users still need to test the app and provide feedback before Phase 6 is declared 100% complete.
