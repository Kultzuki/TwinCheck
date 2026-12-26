# TwinCheck benchmark findings

The [full results](PHASE3_RESULTS.md) include the 80-case ledger, provider confidence breakdowns, detection times, controls and checkpoints. See the [scoring plan](PHASE3_PROTOCOL.md) and [reviewer agreement](REVIEW_AGREEMENT.md). Predictions were computed without reading either review sheet. The operator already knew the reviewer summaries when designing the comparison.

## What the evidence supports

On the 54 real alerts with definite agreement, TwinCheck gave 40 correct answers, six answers that differed from reviewers and eight holds. Basic greenness gave 43 correct and 11 different answers. On the 46 cases all methods decided, TwinCheck agreed on 40, spatial twins on 39 and basic greenness on 37. The three extra correct answers over basic came from finding more losses. Both made four false alarms on that subset.

TwinCheck traded speed for confirmation. Among the 25 losses all three caught at some point, the median wait was 22 days for TwinCheck versus 15 for basic and 16 for twins. These are days from the alert, not the day trees were removed. An early negative should be checked again.

The twins method changes which forest pixels and dates qualify as well as subtracting local change. Holding those pixels, dates and gates fixed, subtraction alone changed zero final calls on the 54. It did change some earlier calls. We cannot credit the final advantage to subtraction alone or isolate radar's contribution from persistence with this comparison.

## Cases to inspect

- CASE-20 and CASE-71 show why a single final snapshot can be misleading. Both simple methods ended negative. TwinCheck retained support from earlier evidence. CASE-78 was also caught by the twins method.
- CASE-38 and CASE-80 were the two missed losses. Both triggered a separate nearby-change warning, with 2.60 and 0.28 ha respectively in the surrounding band. Keep the nearby overlay visible without counting it as loss inside the alert.
- CASE-37 had only one eligible twin. Basic NDVI flagged a large decline. Keep a manual review route for strong change without five comparisons. The invalid reviewer date does not affect the shared loss label.
- CASE-03, 06, 33 and 69 were the four false alarms relative to the blind answers. Radar also supported change on 06 and 69. Independent sensors can agree on a physical change without establishing forest loss.
- Among the nine follow-up loss calls, TwinCheck supported eight and missed CASE-14. It also flagged CASE-40, which the owner identified as previously cultivated. Green crops can pass the pre-alert vegetation gate. Show older land history before escalation.
- CASE-67 was supported on September 7. The owner reported visible change on July 14 before the August 1 alert. The current detector uses earlier imagery for its baseline and cannot independently date a loss before the alert.

## Limits and next action

The sample is small, selected and geographically clustered. Reviewers used selected colour panels, while algorithms could use the full eligible series. Agreement with visual interpretation cannot establish field accuracy or authorisation. The ten hidden controls were all negative for all methods. The six unresolved cases remain unscored. Keep secondary review results separate. Preserve this benchmark before changing the engine. For Phase 4, prioritise the dated comparison, a visible hold queue, adjacent change and pre-alert history. Test future rule changes on fresh cases.
