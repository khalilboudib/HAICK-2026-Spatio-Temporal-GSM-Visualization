"""Time application-level SQL, materialization and serialization, excluding HTTP."""
from datetime import date, timedelta
from statistics import median
from time import perf_counter

import orjson

from backend.main import cell_bytes, cells, manifest, segments

first, last = (date.fromisoformat(fn(f["first_day"] for f in manifest())) for fn in (min, max))
month = last - timedelta(days=29)
week = last - timedelta(days=6)


def measure(label, operation):
    samples = []
    for _ in range(7):
        cell_bytes.cache_clear()
        start = perf_counter()
        result = operation()
        samples.append((perf_counter() - start) * 1000)
    print(f"{label:26} {median(samples):6.1f} ms median  {max(samples):6.1f} ms max")
    return orjson.loads(result.body)


for res in range(5, 9):
    measure(f"R{res} archive", lambda: cells(first, last, res))
    measure(f"R{res} week bounded", lambda: cells(week, last, res, 2, 4, 36, 37))
    rows = measure(f"R{res} month", lambda: cells(month, last, res))
    cell = max(rows, key=lambda r: r[1])[0]
    measure(f"R{res} busiest cell details", lambda: segments(cell, month, last))
