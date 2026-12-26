# Phase 0 report

Run 2026-12-23 with `pipeline/00_preflight.py`. **8 of 8 checks pass**; no keys needed. Raw output: `data/preflight_report.json`.

| Check | Evidence |
|---|---|
| Anonymous Planetary Computer access | Sentinel-2, Sentinel-1 and DEM all readable |
| Sentinel-2 | 282 scenes, 65 under 15% cloud, 23 clear dates; brightness offset confirmed |
| Sentinel-1 | 118 scenes in 5 orbit tracks; best track `ascending:149` has 34 |
| Terrain | 166–2,203 m; about 2% steeper than 25° |
| Alert coverage | RADD, GLAD-S2, DIST-ALERT and drivers all cover the area |
| Alert decoding | 1,978 of 1,978 tile dates match the API; 2025-10-01 snapshot available |
| FIRMS fire archive | 4,268 detections in the area and window, across three sensors |
| Demo stories | All 9 stories have a case that passes the numeric check |

NASA Earthdata access: LP DAAC and the ASF radar archive are approved, and OPERA RTC-S1 radar downloads are verified.
