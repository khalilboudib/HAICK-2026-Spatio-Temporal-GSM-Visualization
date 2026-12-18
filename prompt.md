# Objective
Build a complete, production-grade, hackathon-winning solution for the **Spatio-Temporal GSM Data Visualization Challenge (HAICK 2026)** inside this repository.

Before writing code, inspect the repository and any dataset files inside `data/` (or the workspace root) to verify exact filenames, row counts, delimiters, date formats, coordinate bounds, and edge cases. Do NOT fabricate or hardcode mock data—every KPI, map layer, ML output, and statistic in the final report must be computed reproducibly from the actual dataset.

---

## Domain Context & Core Statistical Trap (Must Guide Every Design Decision)
The dataset contains **event-triggered fleet telemetry** logging only when a tracking terminal's GSM signal drops below 30% (`EventDescription`: `Signal GSM < 30%`).
- **The Sampling Bias Trap:** An empty region on the map means either **(a) strong GSM coverage** OR **(b) no fleet vehicle ever passed through**. Never label empty areas as "Good Coverage" or "Healthy." Label them explicitly as **"No Logged Events (Unobserved or ≥30% Signal)"**.
- **Interval Semantics:** Each row is a spatio-temporal interval (`EventStartDate`, `EventStartTime` → `EventEndDate`, `EventEndTime`, `TotalDuration`, `StartLongLat`, `EndLongLat`) with **no device ID**.
- **Schema Quirks to Handle Explicitly:**
  - `StartLongLat` / `EndLongLat` are formatted as `"lon , lat"` strings with spaces around the comma (e.g., `"8.4795 , 26.46986"`). Parse longitude FIRST, latitude SECOND.
  - `EventStartDate` / `EventEndDate` may use `DD/MM/YYYY` format—inspect actual rows and parse deterministically.
  - `TotalDuration` is `HH:MM:SS` (note: hours may exceed 24 for multi-day outages—parse safely without `strptime` 24h overflow).
  - Events frequently cross **hour, midnight, and multi-day boundaries**.
  - `EventValue` is optional—do NOT rely on it for core visualizations.

---

## Target Architecture & Tech Stack
Use a fast, zero-API-key, reproducible stack optimized for a lag-free 5-minute live jury demo:
1. **Data & ML Pipeline (`pipeline/`):** Python (`pandas`, `duckdb`, `h3`, `numpy`, `scikit-learn`, `statsmodels` or `lightgbm`). Outputs clean Parquet files + precomputed aggregates/ML forecasts into `data/processed/`.
2. **Backend API (`backend/`):** Python `FastAPI` + `DuckDB` querying the processed Parquet files directly for sub-100ms filtering across time ranges, spatial bounds, H3 resolutions, and segment inspection.
3. **Frontend Dashboard (`frontend/`):** `React` + `Vite` + `TypeScript` + `Tailwind CSS` + `Deck.gl` + `MapLibre GL` (using free CartoDB DarkMatter / Positron vector tiles—no Mapbox token required) + `Apache ECharts` (for linked brush-and-zoom timelines, calendar heatmaps, horizon/comparison charts, and forecast fan charts).

---

## Repository Structure to Generate
```text
├── data/
│   ├── raw/                     # Place raw dataset here
│   └── processed/               # Generated Parquet & JSON artifacts
├── pipeline/
│   ├── 01_clean_and_enrich.py   # Parsing, midnight splitting, physics features, GPS anomaly rules
│   ├── 02_spatial_h3_agg.py     # Multi-resolution H3 (res 5, 6, 7, 8) & uncertainty metrics
│   ├── 03_ml_forecast_anomaly.py# Bonus Track: Isolation Forest + time-series hotspot/surge forecasting
│   └── run_all.py               # Single-command reproducible pipeline runner
├── backend/
│   ├── main.py                  # FastAPI server + DuckDB analytical endpoints + CORS
│   └── requirements.txt
├── frontend/                    # Vite + React + TypeScript + Deck.gl + ECharts dashboard
├── REPORT.md                    # Data-backed Methodology & Design Report (required by jury)
├── README.md                    # Setup, architecture, and 5-minute demo runbook
└── start.sh                     # Convenience script to launch backend + frontend together