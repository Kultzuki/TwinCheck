# Phase 3C · 80 reviewed areas

See [the frozen scoring plan](PHASE3_PROTOCOL.md). Each case is scored once per checkpoint. A hit means supported loss against a human loss label. Nonforest and no loss both count as negative. A miss is a negative decision on a loss case. Waiting cases are split by the reference answer.

Accuracy, precision, recall and F1 use decided cases only. Coverage shows the share decided. Correct / all counts waiting cases in the denominator. A dash means the rate is undefined. All final results use October 31, 2025.

## Independent agreement (54)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 25 | 6 | 18 | 5 | 0 / 0 | 100.0% | 79.6% | 80.6% | 83.3% | 82.0% | 79.6% |
| Spatial twins | 25 | 4 | 16 | 4 | 1 / 4 | 90.7% | 83.7% | 86.2% | 86.2% | 86.2% | 75.9% |
| TwinCheck | 27 | 4 | 13 | 2 | 1 / 7 | 85.2% | 87.0% | 87.1% | 93.1% | 90.0% | 74.1% |

### Same cases decided by all three (46)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 24 | 4 | 13 | 5 | 0 / 0 | 100.0% | 80.4% | 85.7% | 82.8% | 84.2% | 80.4% |
| Spatial twins | 25 | 3 | 14 | 4 | 0 / 0 | 100.0% | 84.8% | 89.3% | 86.2% | 87.7% | 84.8% |
| TwinCheck | 27 | 4 | 13 | 2 | 0 / 0 | 100.0% | 87.0% | 87.1% | 93.1% | 90.0% | 87.0% |

### Checkpoints against eventual human labels

Early negatives may precede actual clearing. Each entry is hits / false alarms / misses / waiting, followed by coverage.

| Since alert | Basic NDVI | Spatial twins | TwinCheck |
|---|---|---|---|
| 7 | 7 / 0 / 18 / 10 (81.5%) | 7 / 0 / 17 / 10 (81.5%) | 1 / 0 / 7 / 31 (42.6%) |
| 14 | 12 / 3 / 16 / 2 (96.3%) | 10 / 0 / 17 / 7 (87.0%) | 4 / 1 / 9 / 22 (59.3%) |
| 30 | 20 / 4 / 10 / 0 (100.0%) | 17 / 2 / 12 / 5 (90.7%) | 19 / 2 / 7 / 11 (79.6%) |
| end | 25 / 6 / 5 / 0 (100.0%) | 25 / 4 / 4 / 5 (90.7%) | 27 / 4 / 2 / 8 (85.2%) |

### First positive since alert

Medians exclude undetected cases. A reversal here means the final reading was no longer positive.

- Basic NDVI detected 28/30 at least once. Median 15.0 days. Reversals 3.
- Spatial twins detected 25/30 at least once. Median 16 days. Reversals 0.
- TwinCheck detected 27/30 at least once. Median 22 days. Reversals 0.

Among the 25 losses detected by all three, median days in table order were 15, 16, 22.

### Low provider confidence (28)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 14 | 3 | 10 | 1 | 0 / 0 | 100.0% | 85.7% | 82.4% | 93.3% | 87.5% | 85.7% |
| Spatial twins | 14 | 2 | 9 | 1 | 0 / 2 | 92.9% | 88.5% | 87.5% | 93.3% | 90.3% | 82.1% |
| TwinCheck | 14 | 1 | 9 | 1 | 0 / 3 | 89.3% | 92.0% | 93.3% | 93.3% | 93.3% | 82.1% |

### Mixed provider confidence (14)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 3 | 2 | 6 | 3 | 0 / 0 | 100.0% | 64.3% | 60.0% | 50.0% | 54.5% | 64.3% |
| Spatial twins | 4 | 1 | 6 | 2 | 0 / 1 | 92.9% | 76.9% | 80.0% | 66.7% | 72.7% | 71.4% |
| TwinCheck | 5 | 1 | 4 | 1 | 0 / 3 | 78.6% | 81.8% | 83.3% | 83.3% | 83.3% | 64.3% |

### High provider confidence (12)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 8 | 1 | 2 | 1 | 0 / 0 | 100.0% | 83.3% | 88.9% | 88.9% | 88.9% | 83.3% |
| Spatial twins | 7 | 1 | 1 | 1 | 1 / 1 | 83.3% | 80.0% | 87.5% | 87.5% | 87.5% | 66.7% |
| TwinCheck | 8 | 2 | 0 | 0 | 1 / 1 | 83.3% | 80.0% | 80.0% | 100.0% | 88.9% | 66.7% |

### Effect of subtracting nearby forest change

Both rows use identical engine gates, dates and forest pixels. Only the subtraction changes.

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Matched pixels without subtraction | 25 | 4 | 16 | 4 | 1 / 4 | 90.7% | 83.7% | 86.2% | 86.2% | 86.2% | 75.9% |
| Spatial twins | 25 | 4 | 16 | 4 | 1 / 4 | 90.7% | 83.7% | 86.2% | 86.2% | 86.2% | 75.9% |

## Including later visual review (64)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 33 | 7 | 18 | 6 | 0 / 0 | 100.0% | 79.7% | 82.5% | 84.6% | 83.5% | 79.7% |
| Spatial twins | 33 | 5 | 16 | 5 | 1 / 4 | 92.2% | 83.1% | 86.8% | 86.8% | 86.8% | 76.6% |
| TwinCheck | 35 | 5 | 13 | 3 | 1 / 7 | 87.5% | 85.7% | 87.5% | 92.1% | 89.7% | 75.0% |

### Same cases decided by all three (56)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 32 | 5 | 13 | 6 | 0 / 0 | 100.0% | 80.4% | 86.5% | 84.2% | 85.3% | 80.4% |
| Spatial twins | 33 | 4 | 14 | 5 | 0 / 0 | 100.0% | 83.9% | 89.2% | 86.8% | 88.0% | 83.9% |
| TwinCheck | 35 | 5 | 13 | 3 | 0 / 0 | 100.0% | 85.7% | 87.5% | 92.1% | 89.7% | 85.7% |

### Checkpoints against eventual human labels

Early negatives may precede actual clearing. Each entry is hits / false alarms / misses / waiting, followed by coverage.

| Since alert | Basic NDVI | Spatial twins | TwinCheck |
|---|---|---|---|
| 7 | 8 / 0 / 25 / 11 (82.8%) | 8 / 0 / 24 / 11 (82.8%) | 1 / 1 / 14 / 33 (48.4%) |
| 14 | 13 / 4 / 24 / 2 (96.9%) | 11 / 1 / 25 / 7 (89.1%) | 5 / 2 / 14 / 25 (60.9%) |
| 30 | 26 / 5 / 13 / 0 (100.0%) | 21 / 3 / 17 / 5 (92.2%) | 25 / 3 / 9 / 12 (81.2%) |
| end | 33 / 7 / 6 / 0 (100.0%) | 33 / 5 / 5 / 5 (92.2%) | 35 / 5 / 3 / 8 (87.5%) |

### First positive since alert

Medians exclude undetected cases. A reversal here means the final reading was no longer positive.

- Basic NDVI detected 36/39 at least once. Median 17.0 days. Reversals 3.
- Spatial twins detected 33/39 at least once. Median 22 days. Reversals 0.
- TwinCheck detected 35/39 at least once. Median 22 days. Reversals 0.

Among the 33 losses detected by all three, median days in table order were 16, 22, 22.

### Low provider confidence (34)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 18 | 4 | 10 | 2 | 0 / 0 | 100.0% | 82.4% | 81.8% | 90.0% | 85.7% | 82.4% |
| Spatial twins | 18 | 3 | 9 | 2 | 0 / 2 | 94.1% | 84.4% | 85.7% | 90.0% | 87.8% | 79.4% |
| TwinCheck | 18 | 2 | 9 | 2 | 0 / 3 | 91.2% | 87.1% | 90.0% | 90.0% | 90.0% | 79.4% |

### Mixed provider confidence (16)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 5 | 2 | 6 | 3 | 0 / 0 | 100.0% | 68.8% | 71.4% | 62.5% | 66.7% | 68.8% |
| Spatial twins | 6 | 1 | 6 | 2 | 0 / 1 | 93.8% | 80.0% | 85.7% | 75.0% | 80.0% | 75.0% |
| TwinCheck | 7 | 1 | 4 | 1 | 0 / 3 | 81.2% | 84.6% | 87.5% | 87.5% | 87.5% | 68.8% |

### High provider confidence (14)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 10 | 1 | 2 | 1 | 0 / 0 | 100.0% | 85.7% | 90.9% | 90.9% | 90.9% | 85.7% |
| Spatial twins | 9 | 1 | 1 | 1 | 1 / 1 | 85.7% | 83.3% | 90.0% | 90.0% | 90.0% | 71.4% |
| TwinCheck | 10 | 2 | 0 | 0 | 1 / 1 | 85.7% | 83.3% | 83.3% | 100.0% | 90.9% | 71.4% |

### Effect of subtracting nearby forest change

Both rows use identical engine gates, dates and forest pixels. Only the subtraction changes.

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Matched pixels without subtraction | 33 | 5 | 16 | 5 | 1 / 4 | 92.2% | 83.1% | 86.8% | 86.8% | 86.8% | 76.6% |
| Spatial twins | 33 | 5 | 16 | 5 | 1 / 4 | 92.2% | 83.1% | 86.8% | 86.8% | 86.8% | 76.6% |

## Hidden controls (10)

| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Basic NDVI | 0 | 0 | 10 | 0 | 0 / 0 | 100.0% | 100.0% | — | — | — | 100.0% |
| Spatial twins | 0 | 0 | 10 | 0 | 0 / 0 | 100.0% | 100.0% | — | — | — | 100.0% |
| TwinCheck | 0 | 0 | 10 | 0 | 0 / 0 | 100.0% | 100.0% | — | — | — | 100.0% |

## Case ledger

The six unresolved cases are shown without a correctness score. Days are first positive since alert in method order. The original reviewer files are private.

| Case | Sample | Reference | Basic | Twins | Full reading | Days |
|---|---|---|---|---|---|---|
| CASE-01 | unresolved | — | negative | wait | not_enough_evidence | 42 / — / — |
| CASE-02 | follow-up | LOSS | loss | loss | loss_supported | 25 / 35 / 30 |
| CASE-03 | blind | NO LOSS | loss | loss | loss_supported | 12 / 42 / 35 |
| CASE-04 | blind | LOSS | loss | loss | loss_supported | 40 / 40 / 20 |
| CASE-05 | blind | LOSS | loss | loss | loss_supported | 0 / 0 / 2 |
| CASE-06 | blind | NO LOSS | loss | loss | loss_supported | 37 / 35 / 24 |
| CASE-07 | blind | LOSS | loss | loss | loss_supported | 15 / 15 / 15 |
| CASE-08 | unresolved | — | negative | negative | loss_supported | 28 / — / 28 |
| CASE-09 | blind | LOSS | loss | loss | loss_supported | 0 / 0 / 21 |
| CASE-10 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-11 | unresolved | — | negative | negative | loss_supported | 25 / 55 / 10 |
| CASE-12 | follow-up | LOSS | loss | loss | loss_supported | 5 / 5 / 15 |
| CASE-13 | blind | NO LOSS | negative | negative | possible_loss | — / — / — |
| CASE-14 | follow-up | LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-15 | blind | NOT FOREST | negative | wait | not_enough_evidence | — / — / — |
| CASE-16 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-17 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-18 | blind | NO LOSS | loss | loss | possible_loss | 43 / 43 / — |
| CASE-19 | blind | NO LOSS | negative | wait | not_enough_evidence | — / — / — |
| CASE-20 | blind | LOSS | negative | negative | loss_supported | — / — / 10 |
| CASE-21 | unresolved | — | negative | negative | loss_supported | — / — / 33 |
| CASE-22 | blind | NO LOSS | negative | negative | no_loss_seen | 50 / — / — |
| CASE-23 | follow-up | LOSS | loss | loss | loss_supported | 32 / 50 / 15 |
| CASE-24 | blind | LOSS | loss | loss | loss_supported | 8 / 8 / 16 |
| CASE-25 | blind | LOSS | loss | loss | loss_supported | 72 / 72 / 77 |
| CASE-26 | blind | NO LOSS | negative | negative | no_loss_seen | 42 / — / — |
| CASE-27 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-28 | blind | LOSS | loss | loss | loss_supported | 8 / 8 / 30 |
| CASE-29 | blind | LOSS | loss | loss | loss_supported | 30 / 25 / 35 |
| CASE-30 | blind | NO LOSS | negative | wait | not_enough_evidence | — / — / — |
| CASE-31 | blind | NO LOSS | negative | wait | not_enough_evidence | — / — / — |
| CASE-32 | blind | LOSS | loss | loss | loss_supported | 16 / 16 / 16 |
| CASE-33 | blind | NO LOSS | negative | negative | loss_supported | 25 / 30 / 40 |
| CASE-34 | blind | NOT FOREST | loss | negative | not_forest_before | 9 / — / — |
| CASE-35 | blind | LOSS | loss | loss | loss_supported | 57 / 57 / 63 |
| CASE-36 | blind | LOSS | loss | loss | loss_supported | 27 / 52 / 24 |
| CASE-37 | blind | LOSS | loss | wait | not_enough_evidence | 15 / — / — |
| CASE-38 | blind | LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-39 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-40 | follow-up | NOT FOREST | loss | loss | loss_supported | 10 / 10 / 2 |
| CASE-41 | blind | LOSS | loss | loss | loss_supported | 7 / 7 / 10 |
| CASE-42 | follow-up | LOSS | loss | loss | loss_supported | 15 / 20 / 15 |
| CASE-43 | blind | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-44 | blind | NOT FOREST | negative | negative | not_forest_before | — / — / — |
| CASE-45 | blind | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-46 | blind | LOSS | loss | loss | loss_supported | 4 / 4 / 26 |
| CASE-47 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-48 | blind | LOSS | loss | loss | loss_supported | 32 / 33 / 40 |
| CASE-49 | blind | LOSS | loss | loss | loss_supported | 25 / 25 / 35 |
| CASE-50 | follow-up | LOSS | loss | loss | loss_supported | 26 / 41 / 26 |
| CASE-51 | blind | LOSS | loss | loss | loss_supported | 4 / 4 / 24 |
| CASE-52 | follow-up | LOSS | loss | loss | loss_supported | 52 / 52 / 60 |
| CASE-53 | unresolved | — | loss | wait | not_enough_evidence | 0 / — / — |
| CASE-54 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-55 | blind | LOSS | loss | loss | loss_supported | 15 / 17 / 17 |
| CASE-56 | unresolved | — | negative | negative | no_loss_seen | — / — / — |
| CASE-57 | blind | LOSS | loss | loss | loss_supported | 8 / 33 / 33 |
| CASE-58 | blind | LOSS | loss | loss | loss_supported | 9 / 9 / 13 |
| CASE-59 | blind | LOSS | loss | loss | loss_supported | 18 / 22 / 22 |
| CASE-60 | blind | NOT FOREST | negative | negative | not_forest_before | — / — / — |
| CASE-61 | blind | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-62 | follow-up | LOSS | loss | loss | loss_supported | 30 / 30 / 12 |
| CASE-63 | control | NO LOSS | negative | negative | shared_change | — / — / — |
| CASE-64 | blind | NOT FOREST | negative | negative | not_forest_before | — / — / — |
| CASE-65 | blind | LOSS | loss | loss | loss_supported | 0 / 0 / 25 |
| CASE-66 | follow-up | LOSS | loss | loss | loss_supported | 28 / 28 / 31 |
| CASE-67 | blind | LOSS | loss | loss | loss_supported | 32 / 37 / 37 |
| CASE-68 | blind | NO LOSS | loss | negative | possible_loss | 37 / — / — |
| CASE-69 | blind | NO LOSS | loss | loss | loss_supported | 10 / 25 / 10 |
| CASE-70 | blind | NOT FOREST | negative | negative | not_forest_before | — / — / — |
| CASE-71 | blind | LOSS | negative | negative | loss_supported | 42 / — / 49 |
| CASE-72 | blind | NO LOSS | negative | negative | no_loss_seen | 42 / — / — |
| CASE-73 | blind | LOSS | loss | loss | loss_supported | 0 / 0 / 21 |
| CASE-74 | blind | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-75 | blind | LOSS | loss | loss | loss_supported | 8 / 16 / 16 |
| CASE-76 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-77 | control | NO LOSS | negative | negative | no_loss_seen | — / — / — |
| CASE-78 | blind | LOSS | negative | loss | loss_supported | 22 / 39 / 19 |
| CASE-79 | blind | NO LOSS | negative | negative | no_loss_seen | 60 / — / — |
| CASE-80 | blind | LOSS | negative | negative | shared_change | 32 / — / — |
