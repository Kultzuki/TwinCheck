# TwinCheck — Real-User Usability Testing Guide

This guide helps the project team run unassisted usability sessions with **three real people who are unfamiliar with TwinCheck** (anonymised as **Participant A**, **Participant B**, and **Participant C**).

> **Honest research rule:** Do not substitute AI agents, teammates, or existing Phase 3 image-labelling results for real usability testing. Record genuine observations—including confusion, mistakes, and suggestions.

---

## 1. Who to Invite

- **3 people** who have **not** seen TwinCheck before and do **not** need forestry, satellite, or GIS expertise.
- Everyday laptop or tablet users are ideal (testing at a realistic laptop screen such as `1366 × 768` or `1440 × 900` is especially useful).
- Do **not** contact forest officers (per project rules). Friends, classmates, colleagues, or family members unfamiliar with the app are ideal.

---

## 2. Ready-to-Send Invitation Message

> Hi [Name]! I'm building a web app called TwinCheck that helps teams review satellite forest alerts without needing technical GIS training. Could you spare 15–20 minutes to try 7 short tasks on my laptop while I observe? You don't need any background in forestry or satellites—I'm testing the app, not you, and seeing where anything is confusing is the most helpful feedback I can get.

---

## 3. Preparing the Application Before Each Participant

1. Start TwinCheck locally in production mode:
   ```bash
   cd app
   npm run preflight
   npm run start
   ```
2. Open a fresh browser window at:
   **`http://localhost:3000/?workspace=demo`**
   *(Using the isolated Demonstration Workspace ensures participant actions never mix with normal review records and can be cleanly reset between participants.)*
3. Before each new participant:
   - Click **Reset demo** in the amber top bar and confirm so every participant starts from the exact same clean state.
   - Clear the browser's `localStorage` key `twincheck_welcome_seen_v6` (or open an incognito/private window) so the participant sees the genuine first-time welcome experience.

---

## 4. Observer Guide (How to Run the Session)

1. **Set expectations (1 minute):**
   - Explain: *"We are testing TwinCheck, not you. There are no wrong answers. Please think out loud as you go, and let me know whenever something feels unclear."*
   - Hand the participant **`docs/USABILITY_TASKS.md`** (never reveal button names, alert IDs not listed in the task, or the "right" answers).
2. **Stay quiet while they explore:**
   - Resist the urge to point, say *"click there"*, or explain what Watchdog does before Task 5.
   - Only step in if the participant is genuinely stuck for more than ~60–90 seconds or asks to stop; if you help, mark **Assistance required = Yes** on the template.
3. **Record as you observe:**
   - Use a separate local copy of **`docs/USABILITY_FEEDBACK_TEMPLATE.md`** saved inside **`docs/usability_raw/`** (which is excluded from Git so raw notes remain private).
   - Note start/end time per task, hesitation points, misclicks, unexpected terminology, and direct quotes in plain English.
4. **Wrap-up questions (3 minutes):**
   - *"In your own words, what happens if someone dismisses an alert and new satellite images arrive later?"* (Tests whether the Watchdog concept came across.)
   - *"What was the easiest part? What was the most confusing part?"*
   - *"Would you feel comfortable explaining why you made your decision based on what you saw?"*

---

## 5. How to Summarize Results

After completing all 3 sessions, compute the metrics below and enter only the anonymised summary into **`docs/USABILITY_RESULTS.md`**:

- **Overall task completion rate** = `(total tasks completed across all 3 participants) / 21 × 100%`
- **Unassisted completion rate** = `(tasks completed with Assistance = No) / 21 × 100%`
- **Median completion time per task** = the middle value (2nd of 3 sorted times) for each task
- **Watchdog comprehension** = number of participants (out of 3) who accurately explained in their own words how a dismissed alert can return when later clear evidence disagrees
- **Evidence comprehension** = number of participants (out of 3) who accurately explained what the before/after imagery and nearby forest comparison showed
- **Top usability issues** = group any mistake or confusion experienced by 1 or more participants by severity (`P0` blocker, `P1` major friction, `P2` minor polish) and address high-priority fixes before submission.
