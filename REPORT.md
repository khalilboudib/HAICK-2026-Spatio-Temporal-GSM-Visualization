# Signal Atlas · HAICK 2026

## What the logs support

**16,093,141 mapped starts** generated **947,359.5 event-hours** across the full interval ledger. The busiest resolution-5 cell accounted for 9.6% of mapped starts. It is a candidate for a repeat drive with continuous measurements. Its rank can reflect route frequency, fleet concentration, reporting behaviour and signal conditions.

Every log is triggered by GSM signal below 30%. Empty geography means **No Logged Events (Unobserved or ≥30% Signal)**. There is no device ID, distance travelled under normal signal or observation-time denominator. These data cannot estimate coverage probability, distinct affected vehicles or network uptime. Overlapping intervals can contribute simultaneous event-hours.

## Reconciliation

The supplied archive contains 334 CSVs and 16,113,835 rows from 2023-03-01 to 2024-03-30 by start date. Missing file dates are 2023-10-01 through 2023-11-30, 2023-12-15. The pipeline reads 184 comma files and 150 semicolon files, strips the header BOM and tolerates the extra EventType column in 2 files. The source manifest records every filename, delimiter, row count and observed date range.

| Check | Rows |
|---|---:|
| Missing or invalid timestamp | 106 |
| Zero duration | 4,076 |
| Reversed interval | 3 |
| Accepted positive intervals | 16,109,650 |
| Accepted without a usable endpoint | 16,509 |
| Accepted and mapped | 16,093,141 |
| Mapped via end coordinate | 3,386,627 |
| Implied speed above 200 km/h | 38,999 |
| Mapped with any GPS flag | 9 |

Flag counts describe subsets of mapped intervals. Source rows are retained independently because identical values cannot establish device identity. Quarantine preserves excluded rows. EventValue plays no role.

## Interval and location decisions

Parse day/month/year and the 24-hour clock in source time. Compute elapsed seconds from timestamps and compare with independently parsed hours × 3,600 plus minutes × 60 plus seconds. There are 4 disagreements including one-sided nulls. The longest elapsed interval is 2,757,028 seconds. Among accepted intervals, 935,438 cross an hour, 2,493 cross midnight and 51 last at least a day.

Intersect each half-open interval with each clock hour. Count its start once and sum only intersecting seconds. Keep carry-over during file gaps. The calendar and model use file dates only. The dashboard's All window ends at the last reporting midnight, leaving 14,710 seconds in the following day available in the API and complete ledger.

Longitude comes first. Across endpoints the raw bounds are [-32.31092, 143.0168] longitude and [-26.31, 44.83322] latitude. The study rectangle uses longitude −9 to 13 and latitude 18 to 38 as a coarse plausibility screen. Border spill and errors inside the rectangle remain possible. Anchor the whole interval at its start, using the end if necessary. Flag either unusable endpoint and flag implausible displacement using great-circle distance with Earth radius 6,371 km. A straight chord in the inspector only connects endpoints. The intervening path is unknown.

## Where and when to investigate

| H3 cell | Centre (lat, lon) | Starts | Full event-hours | GPS flag share |
|---|---|---:|---:|---:|
| `85395a4bfffffff` | 36.7578, 3.0359 | 1,537,391 | 78,174.2 | 16.5% |
| `85395a4ffffffff` | 36.7846, 3.2245 | 684,861 | 35,715.0 | 18.7% |
| `85386243fffffff` | 36.3712, 6.5971 | 386,409 | 22,075.8 | 20.8% |
| `853829b3fffffff` | 36.6357, 3.1518 | 331,130 | 21,158.8 | 20.9% |
| `85382333fffffff` | 35.6485, -0.5399 | 331,122 | 13,843.2 | 13.4% |

The peak reporting day was 2023-03-20 with 76,347 mapped starts. The busiest clock hour began at 11h with 1,827,505 starts across all days. These are useful windows for checking the route mix before allocating field work.

Each resolution indexes the anchor independently. Occupied cell counts are R5 (1,990), R6 (7,683), R7 (24,773), R8 (68,959). Each sums to 16,093,141 starts and 3,410,494,125 seconds. The map uses six log-spaced colours relative to the filtered maximum. Compare values numerically across filters. City names identify nearby places, with no administrative aggregation. Active dates and GPS flag shares indicate evidence volume and location uncertainty. Neither estimates sampling exposure.

## Outliers and predictive validation

Isolation Forest uses log starts, log event-seconds, GPS flag share and weekday across reporting days, with 200 trees, seed 2026 and 3% contamination. It flagged 10 days. The largest anomaly score (0.815) belongs to 2023-12-11, with 14 mapped starts. Investigate reporting completeness before interpreting low volume. This retrospective ranking carries no incident labels.

We forecast three targets independently for the whole mapped fleet and 55 R5 zones. Each eligible zone has starts and completed events on every one of the final 84 reporting days. Together they represent 53.1% of mapped starts in that window. This selection favours heavily travelled or frequently reporting zones. A blank area in the forecast map has insufficient evidence for this model.

Starts count on the start date. Event-hours include only overlap with the calendar day. Median minutes measure the length of low-signal intervals completed that day, so unfinished events cannot contribute a future duration. These records do not establish the duration of a network outage.

For each of four rolling weekly validation windows, fit a weekday regression to the preceding 56 days, repeat the previous week and fit an Extra Trees regressor with 48 trees, minimum leaf size two and seed 2026. Trees use weekday, lags of one through four weeks and their mean, with an expanding training window after the first four weeks. Every lag is available before each forecast week. The method with the lowest mean absolute error wins independently for each zone and target.

| Target | Fleet OLS MAE | Fleet seasonal MAE | Fleet trees MAE | Fleet choice | Zones choosing trees | Zone-days flagged |
|---|---:|---:|---:|---|---:|---:|
| Starts | 5,757.527 | 3,527.679 | 3,994.391 | Seasonal naïve | 6 | 1 |
| Event-hours | 357.357 | 224.878 | 259.955 | Seasonal naïve | 4 | 1 |
| Median minutes | 0.020 | 0.032 | 0.024 | Weekday OLS | 12 | 9 |

For 2024-03-31 through 2024-04-06, a review flag means the unrounded point forecast is at least 25% above the median of the previous eight matching weekdays and exceeds that median by more than the selected model's validation error. This is a screening threshold chosen for the dashboard. No verified outage labels are available to measure alert precision. Check reporting continuity, GPS flags and historical intervals before scheduling a repeat drive.

The fleet starts model (Seasonal naïve) projects a peak of 60,971 starts on 2024-03-31 with an empirical band of 52,623 to 69,319. The half-width is the upper empirical 80th percentile of absolute validation errors. Lower bounds are clipped at zero. Selection and band estimation reuse validation data. There is no independent test period or guarantee of future coverage. Changes in reporting or fleet schedules can invalidate the projection.

## Reproduction

Run `.venv/bin/python pipeline/run_all.py`, then `.venv/bin/python pipeline/report.py > REPORT.md`. The test suite checks reconciliation against the generated Parquet files. The README documents the API, map sources, demo sequence and performance checks.
