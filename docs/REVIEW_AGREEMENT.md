# TwinCheck independent review

Two people reviewed the same 80 sheets independently, according to the project owner. Both returned one answer for every case. No original answers were changed.

| Sample | Exact agreement | Both gave the same definite answer |
|---|---:|---:|
| Low confidence | 29/35 | 28/35 |
| Mixed confidence | 14/20 | 14/20 |
| High confidence | 12/15 | 12/15 |
| All real alerts | 55/70 (78.6%) | 54/70 (77.1%) |
| Hidden controls | 10/10 | 10/10 |
| Complete pack | 65/80 (81.25%) | 64/80 |

Confidence groups come from the alert provider. The sample deliberately includes many low-confidence alerts. These results describe this sample only. Unweighted Cohen’s kappa across the four answers was 0.648 for real alerts and 0.691 with controls included.

## Real alerts

| Reviewer 1 ↓ / Reviewer 2 → | Loss | No loss | Not forest | Cannot tell |
|---|---:|---:|---:|---:|
| Loss | 30 | 0 | 0 | 0 |
| No loss | 12 | 18 | 1 | 1 |
| Not forest | 1 | 0 | 6 | 0 |
| Cannot tell | 0 | 0 | 0 | 1 |

All 12 direct loss versus no-loss splits went in one direction. Several notes mention nearby clearings or river edges. The images should be checked for overlap with the outline before drawing conclusions about either reviewer. Agreement alone cannot establish correctness.

Both reviewers chose the same first visible date on 18 of 30 shared loss calls. Reviewer 2 entered a date absent from CASE-37 and explicitly noted pre-alert change on CASE-67. Preserve both entries. Seek clarification on CASE-37 without showing other answers. Keep pre-alert evidence separate from post-alert detection time.

## Next evaluation

Freeze the two original files, engine rules, comparison rule and scoring plan before examining engine performance. Use the 54 definite agreements for primary comparison, keeping 30 loss, 18 no loss and 6 nonforest labels distinct. Report 15 disagreements and one shared uncertainty separately. Show algorithm abstentions, false alarms and missed losses by confidence group. Compare both methods on identical outlines, observation dates and visibility rules. Separate controls and any later adjudication from the primary results.

Use pipeline/87_reviews.py with openpyxl to reproduce the private audit locally. Keep raw reviews and the case key private.

## Follow-up after blind review

A subsequent visual inspection supplied by the project owner reported visible loss inside or overlapping the outline in nine of the twelve direct splits, often clearer in later panels. Three remained ambiguous. The earlier boundary explanation drawn from comments alone was incomplete. Keep these follow-up judgements separate from the original reviewer counts.
