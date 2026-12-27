# TwinCheck — Live Browser Demonstration Guide

This guide gives a repeatable, browser-only walkthrough of TwinCheck inside the **isolated Demonstration Workspace** (`?workspace=demo`). It requires **zero SQL commands, zero database editing, zero JSON hand-editing, and zero internet access**.

> **Central theme:** *"Every dismissal is a prediction that new satellite evidence can prove wrong."*

---

## 1. Before You Start (30 Seconds)

Run the offline preflight check and start the production server:

```bash
cd app
npm run preflight
npm run start
```

Open **`http://localhost:3000/?workspace=demo`** in Chromium/Chrome (works cleanly at **`1366 × 768`** laptop/projector resolution).  
If leftover demo records exist from a practice run, click **Reset demo** in the amber top bar and click **Confirm demo reset**.

---

## 2. Full 3-Minute Headline Demo (All Judging Criteria)

### Step 1 — Alert Queue & Priority Transparency (25 sec)
- Start on **`http://localhost:3000/?workspace=demo`**.
- Point out the warm, calm conservation queue for 29 Madre de Dios alerts, separated into **Needs review**, **Urgent priority**, and **Reviewed so far**, plus the offline regional map.
- Expand **Why is this urgent priority?** on the top card to show transparent ordering points (*never* a fake probability percentage).

### Step 2 — Path A: The Wrong Dismissal (`MDD-1245`) — Headline Innovation (85 sec)
- Click **Demo paths** in the top navigation → click **Open Path A (MDD-1245)**.
- Notice the workspace opens cleanly at **September 1, 2025** (`Historical view`)—all later imagery, future twin thumbnails, and the later 2026 provider withdrawal update are strictly hidden (zero future leakage).
- Drag the **Before & After** slider (or use `←` / `→` keys) to show why September 1 is inconclusive (*"More evidence needed"*).
- Scroll to **Record your decision** → click **Dismiss this alert** (`Cloud or cloud shadow`), enter a short note (e.g. *"No clear post-alert view yet on September 1."*), notice the saved Watchdog expectation, and click **Save dismissal**.
- In **Watchdog monitoring · Historical replay**:
  1. Click **View next satellite observation (Sep 2)** → **Check for new evidence**: Watchdog notes an early sign (`possible_loss`), not yet strong enough to reopen a dismissal.
  2. Click **Advance to next usable image (Sep 10)** → **Check for new evidence**: Watchdog skips cloudy September 5 and **reopens the alert early** (ahead of the Sep 15 scheduled check!).
- Highlight the **This alert needs another look** reopened banner: **What you expected / What changed / Why it returned**, with side-by-side original vs. triggering satellite images.
- Click **Flag for investigation** and save a fresh human decision.

### Step 3 — Path B: Genuine Cloud False Positive (`MDD-3087`) (35 sec)
- Click **Demo paths** → **Open Path B (MDD-3087)**.
- Show the cloud-covered alert day on **September 20, 2025**.
- Dismiss for `Cloud or cloud shadow`, click **Advance to next usable image**, and click **Check for new evidence**.
- Show that later clear imagery confirms intact forest—Watchdog reports **Original expectation supported** with **zero unnecessary reopening**.

### Step 4 — Path F: Tamper-Evident Audit Verification (35 sec)
- Return to **`MDD-1245`** (or click **Demo paths → Open Path F**), scroll to **Tamper-evident review history**.
- Click **Verify review history** → green **Review history verified** with SHA-256 chain reference.
- Click **Test tamper detection** → red **Changes detected** on an isolated in-memory copy, then click **Re-verify original stored history →** to prove the real database was untouched.
- Optionally mention **Research & results** (`/validation`) for the 80-case blind benchmark (`F1 90.0%`, `0.42%` quiet-forest control flag rate, and honest limitations).

---

## 3. Short 90-Second Fallback Path (Tight Judge Time)

If judges only have 90 seconds:
1. Open **`http://localhost:3000/cases/MDD-1245?workspace=demo&as_of=2025-09-01`** directly.
2. Dismiss on Sept 1 (`Cloud or cloud shadow`) → advance to Sept 10 → click **Check for new evidence** → show the **Reopened by Watchdog** before/after comparison banner (45 sec).
3. Scroll to **Tamper-evident review history** → click **Verify review history** → click **Test tamper detection** (25 sec).
4. Mention **`MDD-3087`** (cloud false positive stays closed) and **`MDD-1197`** (Spatial Twins seasonal browning) via **Demo paths** (20 sec).

---

## 4. Handling Unexpected Judge Requests

- **"Show me seasonal change / Spatial Twins":** Click **Demo paths → Open Path C (`MDD-1197`)** and show the greenness-over-time chart + side-by-side patch comparison.
- **"Show me a real clearing inside a reserve + map notes":** Click **Demo paths → Open Path D (`MDD-0235`)**, toggle **Highlight change**, switch to **Explore on Map & Draw Notes**, and place a pin or polygon.
- **"What's the difference between Hold and Dismiss?":** Click **Demo paths → Open Path E (`MDD-0093`)**—a hold returns on Aug 31 once clear views arrive, whereas a dismissal waits for stronger contradictory evidence on Sep 10.
- **"Can I see the scientific validation / limitations?":** Click **Research & results** in the top navigation bar.
- **Browser restart or messy state:** Simply click **Reset demo** in the amber Demo Workspace bar—everything resets cleanly in under a second without touching normal reviews.
