# Signal Atlas

A local, key-free explorer for the HAICK 2026 spatio-temporal GSM challenge. It connects fleet event intervals to H3 cells, clock-hour profiles and a seven-day forecast. Read the [jury report](REPORT.md) for findings, model validation and uncertainty.

**No Logged Events (Unobserved or ≥30% Signal)** is the only interpretation of empty geography these reports support. Only terminals with low-signal events appear in this archive. Starts and event-hours have no travel-time or device denominator.

![Signal Atlas showing mapped GSM event starts in March 2024](docs/explorer.png)

## Launch

On this prepared workspace run `./start.sh` and open [Signal Atlas](http://127.0.0.1:5173). The script uses the repository's `.venv`, builds missing artifacts, launches Uvicorn and serves the built Vite app on loopback. Ctrl+C stops both services.

For a fresh Linux checkout use Python 3.12, Node 24, npm and a WebGL 2 browser. Keep symlinks enabled. The 334 supplied CSVs remain tracked in `Rapports Signal GSM/`. The relative link `data/raw/reports` points there to avoid a second copy.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
.venv/bin/python pipeline/run_all.py
npm --prefix frontend run build
./start.sh
```

Allow a few minutes before the demo for the first build. Reserve at least 4 GB of free disk for intermediate and final data, in addition to the checkout and dependencies. Generated datasets occupy about 1.4 GB locally. After updating the CSVs, stop the services, rerun the pipeline, regenerate the report and restart to clear process caches. The pipeline stages results in a temporary directory and checks the complete start and duration totals before replacing `data/processed/`. Keep personal files outside this generated directory.

For development run `.venv/bin/python -m uvicorn backend.main:app --reload` and `npm --prefix frontend run dev` in separate terminals. The Vite proxy forwards `/api` to port 8000. [Interactive API docs](http://127.0.0.1:8000/docs) are local. Keep the services private because interval inspection returns raw coordinates and timestamps. The preview server is intended for a local jury demo.

## Five-minute jury walkthrough

| Time | Demonstration |
|---|---|
| 0 to 1 min | Open **Data notes**. Explain why a blank area can mean no vehicle passed through. Point out the trigger threshold and why hours from different devices can overlap. |
| 1 to 2 min | In **Explorer** choose **All**, drag across the lower timeline strip, then restore **30D**. Switch from event starts to logged hours. Click a bar for a single day or press play to advance through reporting dates. |
| 2 to 3 min | Open the leading hotspot. Click an interval to inspect the original file, row and usable endpoints. Return to the overview, switch to H3 resolution 7 or 8 and use the cube to view relative heights. The crosshair resets the camera and the globe shows the entire study region. |
| 3 to 4 min | In **Patterns**, inspect the missing months, then select an unusual December day. Compare the clock-hour profiles. The two-band horizon chart folds the upper half of each absolute difference over the lower half. Colour gives direction. Mention that different reporting-day counts affect totals. |
| 4 to 5 min | In **Forecast**, select **Median duration**, choose a day with review flags and click a zone. Compare the forecast with its weekday median and validation errors. Use **Export week** to save the review list and **Inspect 84-day history** to check the original intervals. |

Date controls apply to Explorer and Patterns. Coordinates in the sidebar are cell centres. Each ranked row represents one cell, so a place name can recur. Panning changes the camera. Rankings, export and totals use the whole study area. The forecast always begins after the last reporting day. The daily timeline leaves file gaps blank. The hours KPI includes known carry-over from earlier intervals even during those gaps.

## Working with the map

Choose a fleet total or use the selector in the map legend to change the metric. Each hotspot row shows the ranked cell surrounded by its six neighbours. The small maps and the large map share the same log scale. Hover or focus a row to locate it, then open it to see the original events.

Press `/` to find an Algerian town or enter an H3 ID at the current resolution. Use the expand control for a full map and Escape to return. Use the Light or Dark toggle in the navigation bar to switch between light and dark themes. Copy the browser URL to reopen a selection on a machine running this project. Links retain the view, dates, metric, resolution and selected cell. Forecast links also include the target, forecast day and zone.

![Hourly comparison and reporting calendar for logged hours](docs/patterns.png)

## Reading the forecast

![Forecast review showing projected median low-signal duration and flagged zones](docs/forecast.png)

The map covers recurring resolution-5 zones with event starts and completions on every day in the last 84 days. Lavender circles show forecast values with a minimum size for selection. Orange circles mark potential surges. The size scale stays fixed across the seven forecast days for each metric. Use the list to disambiguate overlapping markers. The forecast map excludes zones without sufficient logs.

**Logged hours** sum the time all events intersect a day. **Median duration** measures a typical completed event in minutes. The fan chart compares three weeks of history to the forecast. **Inspect 84-day history** opens the selected cell and its longest intervals in Explorer, using the logged-hours layer for both duration targets. A GPS warning or change in route activity can motivate a data check before a field visit.

The review rule compares each prediction with eight prior matching weekdays. It requires at least 25% growth and an increase above validation mean absolute error. The threshold is an operator aid. A missing flag gives no assurance about signal quality.

## Analytical path

| Component | Responsibility |
|---|---|
| `pipeline/01_clean_and_enrich.py` | Inspect BOM and delimiters, parse timestamps and unrestricted duration hours, preserve source row references, compute great-circle displacement and GPS flags. Writes manifest, audit, parsed and quarantine files. |
| `pipeline/02_spatial_h3_agg.py` | Index anchors independently at resolutions 5 to 8. Split at every hour including midnight, conserve seconds, compute daily aggregates, centre tables and full-window totals. |
| `pipeline/03_ml_forecast_anomaly.py` | Fit a seeded Isolation Forest and compare three forecasting methods at rolling weekly origins. Produce daily anomaly scores and forecast JSON. |
| `backend/main.py` | FastAPI with restricted CORS, DuckDB Parquet scans, typed inputs, bounded response cache and per-request cursors. |
| `frontend/` | React, TypeScript, Tailwind and Vite. Deck.gl draws pickable H3 polygons and endpoint lines over MapLibre. Apache ECharts links the date brush, calendar, comparison and forecast charts. |

### Read-only endpoints

- `GET /api/overview` returns audit statistics, reporting days with anomaly flags and hourly values.
- `GET /api/cells?start=2024-03-01&end=2024-03-30&res=5` returns one row per intersecting cell. Columns are H3 ID, starts, overlap seconds, GPS flags and distinct active dates. Optional `west`, `east`, `south` and `north` filter by cell centre. Dates are inclusive in the source clock.
- `GET /api/segments/{cell}?start=2024-03-01&end=2024-03-30&limit=12` returns up to 50 longest intersecting intervals. Durations are for whole source rows. The aggregate endpoints clip intervals to the requested dates.
- `GET /api/forecast` supplies starts, hours, median minutes, the comparison weekday medians, review flags, GPS support and validation scores. Forecast triples contain the lower bound, point estimate and upper bound.

## Verification

```bash
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m backend.benchmark
.venv/bin/python pipeline/report.py > REPORT.md
npm --prefix frontend run build
```

With the two services running, run `npm --prefix frontend test`. Set `CHROME` to the Chrome or Chromium executable if it differs from `/usr/bin/google-chrome`. The Playwright test blocks external browser requests, toggles light and dark themes, clicks a mapped cell, brushes dates, checks a missing month, exercises inspection, resolution and metric controls, downloads both CSVs, reloads a shared forecast and checks all three views at widths from 320 to 1360 pixels. Screenshots go to `/tmp/atlas-*.png`. A failed CARTO request is expected during this offline test.

The benchmark times seven calls per case with the cell response cache cleared. It includes DuckDB execution, result conversion and serialization. It excludes HTTP, rendering and first browser load. On the development machine the tested medians were below 100 ms for the archive, a bounded week, a month and the busiest cell's intervals at each resolution. Other windows, cold disk and hardware can differ. Preload the dashboard before presenting because the mapping and chart libraries make the initial bundle large.

The three screenshots come from the offline Chrome test against the supplied reports: home, patterns, and forecast.

## Cartography

The basemap uses local [Natural Earth](https://www.naturalearthdata.com/) boundaries via world-atlas. The build extracts nearby place names from [GeoNames](https://www.geonames.org/) via all-the-cities, with attribution under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Optional [CARTO Dark Matter](https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json) vector linework uses [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Those tile requests reveal the viewed area to the map provider. The telemetry stays local. Base geography and fonts are bundled so the demonstration can run offline after installation.
