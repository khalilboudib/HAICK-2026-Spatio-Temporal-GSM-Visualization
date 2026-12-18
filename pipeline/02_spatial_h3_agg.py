"""Index actual anchor positions independently at each H3 resolution."""
import json
import os

import h3.api.basic_int as h3
import numpy as np
import pyarrow as pa

from common import OUT, db

os.chdir(OUT)
levels = range(5, 9)


def index(lat, lon, level):
    res = level[0].as_py()
    pairs = zip(lat.to_numpy(), lon.to_numpy())
    return pa.array(np.fromiter((h3.latlng_to_cell(y, x, res) for y, x in pairs),
                                dtype=np.uint64, count=len(lat)))


db.create_function("h3id", index, ["DOUBLE", "DOUBLE", "INTEGER"], "UBIGINT", type="arrow")
columns = ", ".join(f"h3id(lat, lon, {r}) AS h{r}" for r in levels)


def index_events():
    for path in sorted(OUT.glob("parsed_*.parquet")):
        part = path.stem.split("_")[1]
        print("Indexing", path.name, flush=True)
        db.execute(f"""
          COPY (
            SELECT src,line,t0,t1,seconds,reported,x0,y0,x1,y1,km::FLOAT AS km,
                   kph::FLOAT AS kph,jump,NOT a AS fallback,NOT b AS bad_end,{columns}
            FROM '{path.name}' WHERE valid AND lon IS NOT NULL ORDER BY h5,t0,src,line
          ) TO 'events_{part}.parquet' (ROW_GROUP_SIZE 8192, COMPRESSION ZSTD)
        """)
        # A duration belongs to every intersected hour. A start belongs only to the first.
        db.execute(f"""
          COPY (
            WITH slices AS (
              SELECT *, unnest(generate_series(date_trunc('hour',t0),
                date_trunc('hour',t1 - INTERVAL 1 SECOND), INTERVAL 1 HOUR)) AS bucket
              FROM 'events_{part}.parquet'
            )
            SELECT h5,h6,h7,h8,bucket,(t0>=bucket)::INT AS n,
              date_diff('second', greatest(t0,bucket),least(t1,bucket+INTERVAL 1 HOUR))::INT AS secs,
              (t0>=bucket AND (jump OR fallback OR bad_end))::INT AS flagged
            FROM slices ORDER BY bucket
          ) TO 'hours_{part}.parquet' (ROW_GROUP_SIZE 16384, COMPRESSION ZSTD)
        """)


def aggregate():
    last_day = max(f["last_day"] for f in json.loads((OUT / "manifest.json").read_text()))
    for r in levels:
        for hours in sorted(OUT.glob("hours_*.parquet")):
            print("Daily totals", r, hours.name, flush=True)
            db.execute(f"""
              COPY (
                SELECT bucket::DATE AS day, h{r} AS cell, sum(n)::INT AS n,
                  sum(secs)::BIGINT AS secs, sum(flagged)::INT AS flagged
                FROM '{hours.name}' GROUP BY day, cell ORDER BY day,cell
              ) TO 'daily{r}_{hours.stem}.parquet' (ROW_GROUP_SIZE 16384, COMPRESSION ZSTD)
            """)
        cells = db.sql(f"SELECT DISTINCT cell FROM 'daily{r}_*.parquet' ORDER BY cell").fetchnumpy()["cell"]
        lat, lon = np.array([h3.cell_to_latlng(int(c)) for c in cells]).T
        centers = pa.table({"cell": cells, "lat": lat, "lon": lon})
        db.execute(f"""COPY (FROM centers) TO 'centers{r}.parquet'""")
        # Date controls end on the last reporting day. Preserve spillover separately
        # in total so the complete interval ledger can also be queried and audited.
        for name, where in [("total", ""), ("archive", f"WHERE day <= DATE '{last_day}'")]:
            db.execute(f"""
              COPY (SELECT cell, sum(n)::INT AS n, sum(secs)::BIGINT AS secs,
                     sum(flagged)::INT AS flagged, count(DISTINCT day) AS days
                    FROM 'daily{r}_*.parquet' {where} GROUP BY cell ORDER BY cell)
              TO '{name}{r}.parquet' (COMPRESSION ZSTD)
            """)
    db.execute("""COPY (SELECT bucket,sum(n)::INT AS n,sum(secs)::BIGINT AS secs,
                sum(flagged)::INT AS flagged FROM 'hours_*.parquet' GROUP BY bucket ORDER BY bucket)
                TO 'timeline.parquet'""")


if __name__ == "__main__":
    index_events()
    aggregate()
