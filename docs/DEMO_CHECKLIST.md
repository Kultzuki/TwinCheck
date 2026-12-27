# TwinCheck — Pre-Demonstration Checklist

Complete this quick checklist 10 minutes before presenting or handing the laptop to judges.

---

## 1. Build & Offline Preflight
- [ ] Run `cd app && npm run preflight` and confirm **`PREFLIGHT READY`** (0 failures).
- [ ] Start the production server (never `next dev` during judging):
  ```bash
  cd app && npm run start
  ```
- [ ] Verify offline readiness: turn off Wi-Fi (or block external requests in DevTools) and reload `http://localhost:3000/?workspace=demo`, `/cases/MDD-1245?workspace=demo`, `/history?workspace=demo`, `/how-it-works`, and `/validation`.

## 2. Clean Isolated Demonstration Workspace
- [ ] Confirm the amber **`Demo workspace`** bar is visible at the top of the browser window.
- [ ] Click **`Reset demo`** → **`Confirm demo reset`** so the demo starts with 0 stale decisions and 0 stale map notes.
- [ ] Verify normal workspace (`http://localhost:3000/`) remains completely separate.

## 3. Display, Projector & Accessibility Check
- [ ] Check viewport at **`1366 × 768`** (or projector native resolution) at 100% browser zoom.
- [ ] Verify Before & After satellite slider, Watchdog controls, and Demo paths modal are crisp and readable on the projector (high contrast, zero horizontal scrolling).
- [ ] Close unrelated browser tabs and system notifications.

## 4. Backup Readiness
- [ ] Keep **`docs/DEMO_GUIDE.md`** open in a separate notes window or printed on paper.
- [ ] Confirm local fallback screenshots are saved in your presentation folder (never committed to Git).
- [ ] Test one quick dry run of **Path A (`MDD-1245`)** and click **`Reset demo`** afterward so the app is spotless for judges.
