# TwinCheck Watchdog Rule Matrix (`watchdog-rules/1.0`)

TwinCheck's Watchdog engine (`app/src/lib/watchdog.ts`) is a pure, deterministic, versioned rule evaluator that checks whether newly available satellite evidence supports or contradicts a recorded dismissal or hold. It uses zero LLMs, zero fabricated data, and reuses the existing scientifically validated thresholds from `pipeline/config.json`.

---

## 1. Strict Evidence Eligibility Rules

Before any reason-specific rule runs, Watchdog enforces these hard eligibility gates:

1. **Post-baseline only:** Only timeline steps and observations strictly after the original decision's evidence date (`as_of > baseline_as_of` and `obs.date > baseline_as_of`) are eligible.
2. **Bounded by selected historical date:** Evaluation is strictly bounded by `evaluation_as_of` (`obs.date <= evaluation_as_of` and `obs.known_date <= evaluation_as_of`). System wall-clock time is never used to determine evidence availability during archived replay.
3. **Optical usability gate:** Sentinel-2 passes must be at least **70% clear** (`clear >= 0.70`) and have at least **5 clear matched spatial twins** (`twins >= 5`) where an engine optical row exists. Cloudy or shadowed passes are explicitly excluded and can never independently reopen an alert.
4. **Radar eligibility gate:** Same-track OPERA RTC-S1 radar passes must have a genuinely new post-baseline acquisition (`total_after > baseline.total_after` or a new rolling-window `last_date` / `window_dates`, with `last_date > baseline_as_of` or `last_known_at > baseline_as_of`, and `known_date <= evaluation_as_of`) and a valid twin-adjusted comparison (`gap_db` present). Using uncapped `total_after` and rolling-window signatures ensures 4th+ passes on a track are still detected even though the measurement window (`after`) stays capped at the 3 most recent passes. Repeated unchanged cumulative radar readings do not count as new evidence.
5. **No future-data or withdrawal leakage:** Retrospective 2026 provider withdrawal statistics (`retrospective.withdrawn_frac`) are never read by Watchdog. Provider withdrawal neither triggers reopening nor validates a dismissal.
6. **Scheduled check policy (`check_after_date`):**
   - Reaching `check_after_date` without new usable evidence sets `monitoring_state: "check_due"` and **never** reopens the alert. Elapsed time is never proof of forest loss.
   - Strong contradictory evidence available *before* `check_after_date` triggers `early_reconsideration: true` and reopens immediately (e.g., `MDD-1245` dismissed on 1 Sep with routine check on 15 Sep reopens on 10 Sep when sustained loss is supported).
7. **Idempotency & supersession:** An identical `(decision_uuid, evaluation_as_of, outcome, evidence_fingerprint)` check never creates duplicate database events. Once a decision has already reopened a case, repeated checks do not create duplicate reopening events. Once a reviewer records a fresh human decision, the earlier decision is superseded and can no longer reopen the case.

---

## 2. Dismissal Rule Matrix (`action = "dismiss"`)

Dismissals require a **relevant contradiction** of the reviewer's recorded expectation before reopening.

| Reason Code | Expected Observation | Relevant Evidence & Quality Gate | Supports Original | Contradicts & Reopens | Requires Another Check | Support Level & Limitations |
|---|---|---|---|---|---|---|
| `cloud_or_shadow` | Subsequent clear passes show intact forest canopy. | Post-baseline clear optical (`>=70%` clear, `>=5` twins) + same-track radar. Cloudy passes excluded. | `no_loss_seen` or `shared_change` on new clear pass. | Sustained loss (`loss_supported`) on new usable pass(es). | Single `possible_loss` pass or `not_enough_evidence`. | **Full.** Persistent cloud cover can delay confirmation. |
| `seasonal_change` | Area continues tracking matched Spatial Twins. | Post-baseline optical greenness gap vs. `>=5` matched undisturbed twins. | `shared_change` or `no_loss_seen`. | `loss_supported` with `season.status == "local_change"` and `twins_used >= 5`. | Single `possible_loss` pass or `<5` twins. | **Full.** Localized micro-climate drought on unusual soil could still differ from twins. |
| `river_or_sandbar` | Change remains confined to river channel or sediment. | Prior-forest status, sustained loss on forested pixels, and 100 m nearby-band loss. | `not_forest_before` or `no_loss_seen` with no new adjacent clearing. | `loss_supported` on forested pixels (`river != not_forest_before`), OR new nearby clearing (`>=0.20 ha` growth). | Single ambiguous pass. | **Partial.** Imagery cannot separate natural riverbank erosion from human clearing. |
| `previously_nonforest` | Land stays non-forest with no expansion into forest. | Prior-forest status, forested-pixel loss, and 100 m nearby-band loss. | `not_forest_before` or `no_loss_seen` with no new adjacent clearing. | `loss_supported` on forested pixels OR new nearby forest loss (`>=0.20 ha` growth). | Single preliminary pass. | **Partial.** Expansion is measured inside the outline and 100 m buffer only. |
| `agricultural_activity` | Changes stay confined to existing cultivated land. | Prior-forest baseline, sustained loss, and 100 m nearby-band expansion. | `no_loss_seen` or `shared_change` without adjacent expansion. | `loss_supported` on previously intact forest (`forest_before`) OR new adjacent expansion (`>=0.20 ha`). | `possible_loss` or `loss_supported` on `part_forest` returns `limited_evidence_manual_review`. | **Partial (honest limit).** TwinCheck has no cadastral/farm parcel boundaries. |
| `sensor_disagreement` | Further clear optical views confirm intact canopy. | Clear optical passes (`>=70%`, `>=5` twins) and optical/radar convergence. | Clear optical passes show `no_loss_seen` or `shared_change`. | Clear optical confirms `loss_supported` or optical + radar converge on loss. | Radar-only shift without optical confirmation, or single `possible_loss`. | **Full.** Steep-slope radar artifacts never override clear optical views. |
| `no_persistent_loss` | Future clear views remain consistent with forest baseline. | Clear optical passes (`>=70%`, `>=5` twins) and radar. | `no_loss_seen` or `shared_change`. | `loss_supported` backed by new usable passes. | Single `possible_loss` pass. | **Full.** Sub-0.20 ha selective disturbances may stay below thresholds. |
| `other_dismiss` | No sustained forest loss in subsequent usable passes. | Structured optical and radar engine readings (no free-text parsing). | `no_loss_seen`, `shared_change`, or `not_forest_before`. | `loss_supported` backed by new usable passes. | `possible_loss` or `not_enough_evidence`. | **Conservative fallback.** Arbitrary free-text expectations cannot be verified automatically. |

---

## 3. Hold Rule Matrix (`action = "hold"`)

Holds represent a reviewer pausing for informative observations. A held alert can return for human review when sufficiently informative new imagery arrives—even before full `loss_supported` is reached.

| Reason Code | Expected Observation | Wakes Up (Reopens for Review) When | Remains Waiting When |
|---|---|---|---|
| `insufficient_imagery` | Clear passes arrive to reveal the site. | Multiple clear views become available (`cloud.status == "enough_views"` with `>=5` twins) OR any decisive reading (`loss_supported`, `no_loss_seen`, `shared_change`, `not_forest_before`). | Only cloudy passes or a single preliminary pass (`one_view`) arrived. |
| `single_observation_only` | A follow-up clear pass confirms or refutes the first view. | Additional clear optical view reaches `enough_views`, radar supports loss, or reading becomes decisive. | Subsequent passes were cloudy or lacked matched twins. |
| `insufficient_twins` | Later clear passes achieve `>=5` matched comparison forests. | `twins_used >= 5` with an informative reading, or a decisive reading is reached. | `twins_used < 5` and reading remains `not_enough_evidence` (e.g., `MDD-2990`). |
| `sensor_disagreement_hold` | Optical and radar converge or clear optical becomes decisive. | Optical and radar agree on loss or no change, or reading reaches a decisive state. | Signals remain mixed without decisive optical views. |
| `cause_unclear_hold` | Monitor whether the affected area expands. | Measured loss inside outline or nearby grows by `>=0.20 ha` (computed in exact integer hundredths of a hectare from a known non-null baseline), or reading escalates to `loss_supported`. | Area remains stable without measurable expansion, or baseline area was unknown (`null`) and the first-time measurement has not yet reached `loss_supported`. |
