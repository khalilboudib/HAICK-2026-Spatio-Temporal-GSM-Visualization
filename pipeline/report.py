"""Render the jury report from a completed build. Run from the repository root."""
import json
import os
from datetime import date, timedelta

from common import OUT, db

os.chdir(OUT)
a = json.loads((OUT / "audit.json").read_text())
files = json.loads((OUT / "manifest.json").read_text())
forecast = json.loads((OUT / "forecast.json").read_text())
fleet = forecast["fleet"]
dates = {date.fromisoformat(f["first_day"]) for f in files}
first, last = min(dates), max(dates)
missing = [first + timedelta(days=i) for i in range((last-first).days+1)
           if first + timedelta(days=i) not in dates]
periods = []
for day in missing:
    if periods and day - periods[-1][1] == timedelta(days=1):
        periods[-1][1] = day
    else:
        periods.append([day, day])
gaps = ", ".join(str(x) if x == y else f"{x} through {y}" for x, y in periods)


def row(sql):
    return db.execute(sql).fetchone()


top = db.execute("""
 SELECT lower(hex(cell)), lat,lon,n,secs,flagged FROM 'total5.parquet'
 JOIN 'centers5.parquet' USING(cell) ORDER BY n DESC,cell LIMIT 5
""").fetchall()
ranking = "\n".join(f"| `{key}` | {lat:.4f}, {lon:.4f} | {n:,} | {seconds/3600:,.1f} | {flags/n:.1%} |"
                    for key, lat, lon, n, seconds, flags in top)
peak, count = row("SELECT day::DATE,n FROM 'anomalies.parquet' ORDER BY n DESC LIMIT 1")
hour, starts = row("SELECT hour(bucket),sum(n) FROM 'timeline.parquet' GROUP BY 1 ORDER BY 2 DESC LIMIT 1")
odd, volume, score = row("SELECT day::DATE,n,score FROM 'anomalies.parquet' ORDER BY score DESC LIMIT 1")
spill, = row(f"SELECT sum(secs) FROM 'timeline.parquet' WHERE bucket::date > DATE '{last}'")
flags, = row("SELECT sum(flagged) FROM 'total5.parquet'")
sizes = ", ".join(f"R{i} ({row(f"SELECT count(*) FROM 'total{i}.parquet'")[0]:,})" for i in range(5, 9))
best = max(range(7), key=lambda i: fleet["prediction"][i][1])
low, point, high = fleet["prediction"][best]
cells = forecast["cells"]
support = sum(r["starts"] for r in cells.values()) / fleet["starts"]
validation = []
for target, unit in [("starts", "Starts"), ("hours", "Event-hours"), ("minutes", "Median minutes")]:
    result = fleet if target == "starts" else fleet[target]
    zone_models = [r if target == "starts" else r[target] for r in cells.values()]
    flags = sum(sum(m["surge"]) for m in zone_models)
    trees = sum(m["method"] == "Extra Trees" for m in zone_models)
    validation.append(f"| {unit} | {result['ols']:,.3f} | {result['naive']:,.3f} | "
                      f"{result['trees']:,.3f} | {result['method']} | {trees} | {flags} |")
validation = "\n".join(validation)
print(f"""# Signal Atlas · HAICK 2026

## What the logs support

**{a['mapped']:,} mapped starts** generated **{a['mapped_seconds']/3600:,.1f} event-hours** across the full interval ledger. The busiest resolution-5 cell accounted for {top[0][3]/a['mapped']:.1%} of mapped starts. It is a candidate for a repeat drive with continuous measurements. Its rank can reflect route frequency, fleet concentration, reporting behaviour and signal conditions.

Every log is triggered by GSM signal below 30%. Empty geography means **No Logged Events (Unobserved or ≥30% Signal)**. There is no device ID, distance travelled under normal signal or observation-time denominator. These data cannot estimate coverage probability, distinct affected vehicles or network uptime. Overlapping intervals can contribute simultaneous event-hours.

## Reconciliation

The supplied archive contains {len(files)} CSVs and {a['raw']:,} rows from {first} to {last} by start date. Missing file dates are {gaps}. The pipeline reads {sum(f['delimiter']==',' for f in files)} comma files and {sum(f['delimiter']==';' for f in files)} semicolon files, strips the header BOM and tolerates the extra EventType column in {sum(f['event_type'] for f in files)} files. The source manifest records every filename, delimiter, row count and observed date range.

| Check | Rows |
|---|---:|
| Missing or invalid timestamp | {a['invalid_time']:,} |
| Zero duration | {a['zero']:,} |
| Reversed interval | {a['reversed']:,} |
| Accepted positive intervals | {a['accepted']:,} |
| Accepted without a usable endpoint | {a['unlocated']:,} |
| Accepted and mapped | {a['mapped']:,} |
| Mapped via end coordinate | {a['fallback']:,} |
| Implied speed above 200 km/h | {a['jumps']:,} |
| Mapped with any GPS flag | {flags:,} |

Flag counts describe subsets of mapped intervals. Source rows are retained independently because identical values cannot establish device identity. Quarantine preserves excluded rows. EventValue plays no role.

## Interval and location decisions

Parse day/month/year and the 24-hour clock in source time. Compute elapsed seconds from timestamps and compare with independently parsed hours × 3,600 plus minutes × 60 plus seconds. There are {a['mismatches']:,} disagreements including one-sided nulls. The longest elapsed interval is {a['longest']:,} seconds. Among accepted intervals, {a['cross_hour']:,} cross an hour, {a['cross_day']:,} cross midnight and {a['long_events']:,} last at least a day.

Intersect each half-open interval with each clock hour. Count its start once and sum only intersecting seconds. Keep carry-over during file gaps. The calendar and model use file dates only. The dashboard's All window ends at the last reporting midnight, leaving {spill:,} seconds in the following day available in the API and complete ledger.

Longitude comes first. Across endpoints the raw bounds are [{a['west']}, {a['east']}] longitude and [{a['south']}, {a['north']}] latitude. The study rectangle uses longitude −9 to 13 and latitude 18 to 38 as a coarse plausibility screen. Border spill and errors inside the rectangle remain possible. Anchor the whole interval at its start, using the end if necessary. Flag either unusable endpoint and flag implausible displacement using great-circle distance with Earth radius 6,371 km. A straight chord in the inspector only connects endpoints. The intervening path is unknown.

## Where and when to investigate

| H3 cell | Centre (lat, lon) | Starts | Full event-hours | GPS flag share |
|---|---|---:|---:|---:|
{ranking}

The peak reporting day was {peak} with {count:,} mapped starts. The busiest clock hour began at {hour:02d}h with {starts:,} starts across all days. These are useful windows for checking the route mix before allocating field work.

Each resolution indexes the anchor independently. Occupied cell counts are {sizes}. Each sums to {a['mapped']:,} starts and {a['mapped_seconds']:,} seconds. The map uses six log-spaced colours relative to the filtered maximum. Compare values numerically across filters. City names identify nearby places, with no administrative aggregation. Active dates and GPS flag shares indicate evidence volume and location uncertainty. Neither estimates sampling exposure.

## Outliers and predictive validation

Isolation Forest uses log starts, log event-seconds, GPS flag share and weekday across reporting days, with 200 trees, seed 2026 and 3% contamination. It flagged {row("SELECT countif(anomaly) FROM 'anomalies.parquet'")[0]} days. The largest anomaly score ({score:.3f}) belongs to {odd}, with {volume:,} mapped starts. Investigate reporting completeness before interpreting low volume. This retrospective ranking carries no incident labels.

We forecast three targets independently for the whole mapped fleet and {len(cells)} R5 zones. Each eligible zone has starts and completed events on every one of the final {forecast['supportDays']} reporting days. Together they represent {support:.1%} of mapped starts in that window. This selection favours heavily travelled or frequently reporting zones. A blank area in the forecast map has insufficient evidence for this model.

Starts count on the start date. Event-hours include only overlap with the calendar day. Median minutes measure the length of low-signal intervals completed that day, so unfinished events cannot contribute a future duration. These records do not establish the duration of a network outage.

For each of four rolling weekly validation windows, fit a weekday regression to the preceding 56 days, repeat the previous week and fit an Extra Trees regressor with 48 trees, minimum leaf size two and seed 2026. Trees use weekday, lags of one through four weeks and their mean, with an expanding training window after the first four weeks. Every lag is available before each forecast week. The method with the lowest mean absolute error wins independently for each zone and target.

| Target | Fleet OLS MAE | Fleet seasonal MAE | Fleet trees MAE | Fleet choice | Zones choosing trees | Zone-days flagged |
|---|---:|---:|---:|---|---:|---:|
{validation}

For {forecast['dates'][-7]} through {forecast['dates'][-1]}, a review flag means the unrounded point forecast is at least 25% above the median of the previous eight matching weekdays and exceeds that median by more than the selected model's validation error. This is a screening threshold chosen for the dashboard. No verified outage labels are available to measure alert precision. Check reporting continuity, GPS flags and historical intervals before scheduling a repeat drive.

The fleet starts model ({fleet['method']}) projects a peak of {point:,.0f} starts on {forecast['dates'][-7+best]} with an empirical band of {low:,.0f} to {high:,.0f}. The half-width is the upper empirical 80th percentile of absolute validation errors. Lower bounds are clipped at zero. Selection and band estimation reuse validation data. There is no independent test period or guarantee of future coverage. Changes in reporting or fleet schedules can invalidate the projection.

## Reproduction

Run `.venv/bin/python pipeline/run_all.py`, then `.venv/bin/python pipeline/report.py > REPORT.md`. The test suite checks reconciliation against the generated Parquet files. The README documents the API, map sources, demo sequence and performance checks.""")
