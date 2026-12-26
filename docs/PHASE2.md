# TwinCheck evidence results

## Held-out random areas

By October 31 the engine flagged **2 of 480 forest controls (0.42%)** across 24 areas. Of these, 1 reached supported loss. The rest were possible loss.

| Sample | When | Total | Supported | Possible | No loss seen | Shared change | Previously nonforest | Insufficient |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Forest controls | Day 14 | 480 | 0 | 0 | 345 | 43 | 0 | 92 |
| Forest controls | Day 30 | 480 | 1 | 3 | 432 | 41 | 0 | 3 |
| Forest controls | Oct 31 | 480 | 1 | 1 | 450 | 27 | 0 | 1 |
| Provider alerts | Day 14 | 65 | 36 | 9 | 2 | 0 | 3 | 15 |
| Provider alerts | Day 30 | 65 | 53 | 1 | 3 | 0 | 2 | 6 |
| Provider alerts | Oct 31 | 65 | 57 | 0 | 1 | 0 | 3 | 4 |

### Controls flagged on October 31

| Area | Size (ha) | Reading | Optical views flagged | Radar change relative to twins |
|---|---:|---|---:|---|
| RND-08 | 1.6 | loss supported | 3 of 6 | T149 -0.26 dB, T127 -0.71 dB |
| RND-16 | 0.48 | possible loss | 0 of 6 | T076 +0.99 dB, T127 -1.63 dB |

The two evidence sources can disagree. Keep these cases for review. No thresholds were changed after this test.

## Development areas

| Sample | When | Total | Supported | Possible | No loss seen | Shared change | Previously nonforest | Insufficient |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Forest controls | Day 14 | 580 | 0 | 0 | 439 | 37 | 0 | 104 |
| Forest controls | Day 30 | 580 | 0 | 2 | 506 | 58 | 0 | 14 |
| Forest controls | Oct 31 | 580 | 0 | 2 | 546 | 26 | 0 | 6 |
| Provider alerts | Day 14 | 103 | 75 | 10 | 3 | 0 | 2 | 13 |
| Provider alerts | Day 30 | 103 | 92 | 2 | 3 | 0 | 2 | 4 |
| Provider alerts | Oct 31 | 103 | 97 | 0 | 0 | 1 | 2 | 3 |

## What the numbers mean

- Controls are simulated alerts over previously green forest with no mapped prior loss or high-confidence alert in the original snapshot. Some may have real changes. Nearby patches share imagery, so these observations are correlated.
- Provider alerts are real clusters with at least 90% high-confidence pixels and less than 10% withdrawal. Agreement with them cannot establish accuracy. Blind reviewers are still needed.
- Each column counts cases at that checkpoint. Day 14 and day 30 use only the outline available then. A possible loss can disappear on a later clear view. Insufficient evidence stays in the denominator.
- The 29 development areas informed the rules. The 24 random areas used the same rules without tuning. The 70 reserved clusters were excluded from the self-tests, although some share surrounding imagery.
- The replay uses the October 1, 2025 alert snapshot. A cell enters after three alert pixels. The first qualifying cell may come later than the original alert. Alert dates approximate publication. Daily confidence histories and historical road maps are unavailable.
- Optical and radar images must be acquired and produced by the review date. Each radar track is evaluated separately. Optical loss area counts visible cells in the latest qualifying comparison. Nearby change is separate.

## Shortlist at October 31, 2025

These are selected examples. A loss reading does not establish cause or authorisation.

| Case | First usable outline | Reading | Forest before (ha) | Visible loss (ha) | Radar |
|---|---|---|---:|---:|---|
| MDD-0235 | 2025-08-16 | loss supported | 2.96 | 2.08 | supports loss |
| MDD-0414 | 2025-08-16 | loss supported | 2.84 | 1.84 | supports loss |
| MDD-0063 | 2025-08-18 | loss supported | 7.88 | 6.48 | supports loss |
| MDD-0140 | 2025-08-11 | loss supported | 5.68 | 4.16 | supports loss |
| MDD-0280 | 2025-08-16 | loss supported | 4.04 | 2.92 | supports loss |
| MDD-0489 | 2025-08-01 | loss supported | 2.6 | 2.6 | supports loss |
| MDD-0035 | 2025-08-01 | loss supported | 11.04 | 10.0 | supports loss |
| MDD-0445 | 2025-08-01 | loss supported | 2.32 | 2.12 | not enough |
| MDD-0349 | 2025-08-21 | loss supported | 3.56 | 2.84 | not enough |
| MDD-1245 | 2025-09-01 | loss supported | 0.68 | 0.52 | supports loss |
| MDD-1859 | 2025-09-01 | loss supported | 0.8 | 0.8 | supports loss |
| MDD-2990 | 2025-08-16 | not enough evidence | 0.16 | — | not enough |
| MDD-3412 | 2025-09-01 | loss supported | 0.44 | 0.28 | no change |
| MDD-0093 | 2025-08-16 | loss supported | 6.6 | 5.4 | supports loss |
| MDD-1144 | 2025-08-17 | loss supported | 1.16 | 0.96 | supports loss |
| MDD-1197 | 2025-09-19 | shared change | 1.12 | 0.0 | no change |
| MDD-1741 | 2025-09-19 | shared change | 0.88 | 0.0 | no change |
| MDD-2258 | 2025-09-20 | no loss seen | 0.64 | 0.0 | no change |
| MDD-2818 | 2025-09-17 | no loss seen | 0.32 | 0.0 | no change |
| MDD-3087 | 2025-09-20 | no loss seen | 0.48 | 0.0 | no change |
| MDD-1189 | 2025-09-20 | no loss seen | 1.48 | 0.0 | no change |
| MDD-3414 | 2025-08-05 | no loss seen | 0.32 | 0.0 | no change |
| MDD-2254 | 2025-08-05 | no loss seen | 0.52 | 0.0 | no change |
| MDD-2842 | 2025-08-17 | no loss seen | 0.44 | 0.0 | no change |
| MDD-3417 | 2025-08-17 | no loss seen | 0.44 | 0.0 | no change |
| MDD-0535 | 2025-08-16 | not forest before | 0.0 | — | not enough |
| MDD-1661 | 2025-08-16 | not forest before | 0.0 | — | not enough |
| MDD-2147 | 2025-09-10 | not forest before | 0.0 | — | not enough |
| MDD-0524 | 2025-09-10 | loss supported | 2.4 | 0.52 | no change |
