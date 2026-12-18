"""Read-only analytical service. All date filters use source-local calendar days."""
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Annotated

import duckdb
import h3
import orjson
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/processed"
app = FastAPI(title="Signal Atlas", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=[
    f"http://{host}:5173" for host in ("127.0.0.1", "localhost")
], allow_methods=["GET"])
db = duckdb.connect(config={"threads": 4, "memory_limit": "1GB"})
Resolution = Annotated[int, Query(ge=5, le=8)]


def query(statement, args=(), *, named=False):
    with db.cursor() as cur:
        result = cur.execute(statement.replace("@/", str(OUT).replace("'", "''") + "/"), args)
        if named:
            keys = [col[0] for col in result.description]
            return [dict(zip(keys, row)) for row in result.fetchall()]
        return result.fetchall()


def respond(payload):
    return Response(payload, media_type="application/json")


def check_range(start, end):
    if start > end or end == date.max:
        raise HTTPException(422, "Invalid date range")


@lru_cache(maxsize=1)
def manifest():
    return orjson.loads((OUT / "manifest.json").read_bytes())


@lru_cache(maxsize=1)
def overview_bytes():
    # Keep reporting days distinct from hours contributed by carry-over intervals.
    return orjson.dumps(dict(
        audit=orjson.loads((OUT / "audit.json").read_bytes()),
        days=query("SELECT day::DATE,n,secs,flagged,anomaly,score FROM '@/anomalies.parquet' ORDER BY day"),
        hours=query("SELECT bucket::DATE,hour(bucket),n,secs,flagged FROM '@/timeline.parquet' ORDER BY bucket"),
    ))


@app.get("/api/overview")
def overview():
    return respond(overview_bytes())


@app.get("/api/forecast")
def forecast():
    return respond((OUT / "forecast.json").read_bytes())


@lru_cache(maxsize=20)
def cell_bytes(start, end, res, bounds):
    params = []
    if start <= date.fromisoformat(min(f["first_day"] for f in manifest())) and end >= query(
            "SELECT max(bucket)::DATE FROM '@/timeline.parquet'")[0][0]:
        source = f"FROM '@/total{res}.parquet'"
    elif (start <= date.fromisoformat(min(f["first_day"] for f in manifest()))
          and end == date.fromisoformat(max(f["last_day"] for f in manifest()))):
        source = f"FROM '@/archive{res}.parquet'"
    else:
        source = f"""SELECT cell,sum(n) AS n,sum(secs) AS secs,sum(flagged) AS flagged,
                  count(DISTINCT day) AS days FROM '@/daily{res}_*.parquet'
                  WHERE day BETWEEN ? AND ? GROUP BY cell"""
        params.extend([start, end])
    clause = ""
    if bounds:
        clause = f"""JOIN '@/centers{res}.parquet' USING(cell)
                WHERE lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?"""
        params.extend(bounds)
    return orjson.dumps(query(f"""
        SELECT lower(hex(cell)),n::INT,secs::BIGINT,flagged::INT,days::INT
        FROM ({source}) {clause}
    """, params))


@app.get("/api/cells")
def cells(start: date, end: date, res: Resolution = 5,
          west: float | None = None, east: float | None = None,
          south: float | None = None, north: float | None = None):
    """Rows contain H3 index, starts, overlap seconds, GPS flags and active days."""
    check_range(start, end)
    coords = (west, east, south, north)
    if all(v is None for v in coords):
        coords = None
    elif None in coords or not (-180 <= west <= east <= 180 and -90 <= south <= north <= 90):
        raise HTTPException(422, "Provide an ordered bounding box")
    return respond(cell_bytes(start, end, res, coords))


@app.get("/api/segments/{cell}")
def segments(cell: str, start: date, end: date, limit: Annotated[int, Query(ge=1, le=50)] = 12):
    """Longest full intervals intersecting the selection, with source provenance."""
    check_range(start, end)
    if not h3.is_valid_cell(cell) or h3.get_resolution(cell) not in range(5, 9):
        raise HTTPException(422, "Invalid H3 cell or resolution")
    res = h3.get_resolution(cell)
    rows = query(f"""
        SELECT src,line,t0,t1,seconds,reported,x0,y0,x1,y1,km,kph,jump,fallback,bad_end
        FROM '@/events_*.parquet' WHERE h{res}=? AND t0 < ? AND t1 > ?
        ORDER BY seconds DESC,src,line LIMIT ?
    """, [h3.str_to_int(cell), end + timedelta(days=1), start, limit], named=True)
    for row in rows:
        row["file"] = manifest()[row.pop("src") - 1]["file"]
    return respond(orjson.dumps(rows))
