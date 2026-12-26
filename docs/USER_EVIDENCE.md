# What real users say about forest alerts

Collected 2026-12-23 from published studies, manuals and news. **This is desk research, not our own
user interviews.** Say so in the submission. Reddit could not be read (HTTP 403) and searches found
no usable threads, so nothing here comes from Reddit.

## Findings and what they change in the product

| # | Finding | Source | Design consequence |
|---|---|---|---|
| 1 | In Guna, Madhya Pradesh, field staff checking alerts found "True Positives: 50% depending on month"; false positives were "mostly due to seasonal herbaceous vegetation shifts". | [Rathore, IFS, 2025][guna] | Same-date comparison with similar forest is the first evidence shown |
| 2 | Users are "often overwhelmed by the sheer amount of alerts" and "need to prioritize somehow" (one interviewee). | [Environmental Conservation, 2024][equity] | Ranked queue that explains each rank |
| 3 | In the same study, users ranked better alert *details* first; developers ranked *accuracy* first. Users asked for land cover, cadastral information and cause. | [same][equity] | Show cause and context, not only a score |
| 4 | WRI warns that past alerts "may have been removed in error from the database". | [WRI dataset caution, 2026][wri] | Core case for the Watchdog |
| 5 | In DR Congo, 65% of GLAD alerts first detected in 2017 were never confirmed and were removed, because of both false positives and lack of cloud-free images. | [GFW, 2020][glad] | "Removed" must never be shown as "proven false" |
| 6 | Of 59 alerts checked on the ground in Siak, Indonesia: 44 confirmed, 9 false, 6 could not be verified. | [WRI Indonesia][siak] | "Not enough evidence" is a valid outcome |
| 7 | In Peru the biggest obstacles were governance, budget, staff and unclear responsibility, not technology. | [GFW Peru case study, 2019][peru] | Export a short, portable case file; do not claim the tool solves enforcement |
| 8 | Ugandan rangers often found clearings near the alert rather than inside the exact pixel; some were caused by floods or elephants. | [Mongabay, 2017][uganda] | Show surroundings; never call a clearing "illegal" from imagery |
| 9 | MapBiomas Alerta Perú records rejection reasons including seasonal change, relief shadows, fire and missing imagery. | [MapBiomas Perú method][mapbiomas] | Align our reason codes; do not claim that recording reasons is new |

## The three questions

1. **What makes an alert hard to judge?** Clouds, seasonal change, clearing edges, and no recent or
   sharp imagery (1, 5, 6; the GFW Liberia manual puts most GLAD false positives in Peru at clearing edges).
2. **What is recorded on dismissal?** MapBiomas records a reason. Guna staff submit GPS photos and comments,
   and the divisional officer marks the alert true or false.
3. **Are real clearings ever dismissed?** The provider says removal in error can happen (4). Our own
   comparison found candidate examples, such as MDD-1245. We found no published rate for it.

## Limits

- Finding 1 is one officer's report about his own system, in dry deciduous forest, not Peru.
- Finding 3 comes from a small study: 13 developers and 4 users were interviewed, plus a survey.
- Findings 5, 6 and 7 predate the current alert systems.

[guna]: https://www.ijsat.org/papers/2025/4/9543.pdf
[equity]: https://doi.org/10.1017/s0376892924000274
[wri]: https://datasets.wri.org/datasets/integrated-disturbance-alerts
[glad]: https://www.globalnaturewatch.org/blog/data-and-tools/glad-deforestation-alerts/
[siak]: https://wri-indonesia.org/sites/default/files/2024-04/TN_GLAD%20Use%20Cases_EN_v5.pdf
[peru]: https://www.globalnaturewatch.org/blog/users-in-action/triumphs-and-challenges-of-using-deforestation-alerts-in-peru/
[uganda]: https://news.mongabay.com/2017/07/challenges-to-high-tech-forest-monitoring-lessons-ugandan-parks/
[mapbiomas]: https://peru.alerta.mapbiomas.org/en/metodo-mapbiomas-alerta/
