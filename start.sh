#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x .venv/bin/python || ! -x frontend/node_modules/.bin/vite ]]; then
  echo 'Install the dependencies in README.md first.' >&2
  exit 1
fi
if [[ ! -f data/processed/forecast.json ]]; then
  .venv/bin/python pipeline/run_all.py
elif [[ pipeline/03_ml_forecast_anomaly.py -nt data/processed/forecast.json ]]; then
  .venv/bin/python pipeline/03_ml_forecast_anomaly.py
fi
if [[ ! -f frontend/dist/index.html ]] || [[ -n "$(find frontend/src frontend/index.html frontend/vite.config.ts frontend/geography.mjs frontend/package-lock.json -newer frontend/dist/index.html -print -quit)" ]]; then
  npm --prefix frontend run build
fi
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
api=$!
(cd frontend && exec node_modules/.bin/vite preview) &
ui=$!
trap 'kill "$api" "$ui" 2>/dev/null || true' EXIT
wait -n "$api" "$ui"
