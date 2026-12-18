"""Audit, parse and locate each interval. Preserve raw source and line number."""
import os
from collections import defaultdict

from common import ROOT, OUT, db, records, save

raw = ROOT / "data/raw/reports"
os.chdir(OUT)
groups = defaultdict(list)
manifest = []
for path in sorted(raw.glob("*/*.csv")):
    with path.open(encoding="utf-8-sig") as stream:
        header = stream.readline()
    delimiter = ";" if ";" in header else ","
    groups[(path.parent.name, delimiter, header)].append(str(path))
    manifest.append(dict(file=str(path.relative_to(raw)), delimiter=delimiter,
                         event_type="EventType" in header))
if not manifest:
    raise FileNotFoundError(raw)

db.execute("""
CREATE MACRO stamp(d,t) AS try_strptime(d || ' ' || t, '%d/%m/%Y %H:%M:%S');
CREATE MACRO coord(s,i) AS try_cast(split_part(s, ',', i) AS DOUBLE);
CREATE MACRO plausible(x,y) AS coalesce(x BETWEEN -9 AND 13 AND y BETWEEN 18 AND 38, false);
CREATE MACRO duration(s) AS CASE WHEN regexp_full_match(s,'[0-9]+:[0-5][0-9]:[0-5][0-9]')
 THEN split_part(s,':',1)::BIGINT*3600 + split_part(s,':',2)::INT*60
 + split_part(s,':',3)::INT END;
""")
for index, ((month, delim, header), paths) in enumerate(groups.items()):
    print(month, len(paths), flush=True)
    ids = {str(raw / m["file"]): i for i, m in enumerate(manifest, 1)}
    reads = " UNION ALL ".join(
        f"SELECT {ids[path]}::USMALLINT AS src, (row_number() OVER () + 1)::INT AS line, * "
        f"FROM read_csv('{path.replace(chr(39), chr(39)*2)}', header=true, delim='{delim}', "
        "all_varchar=true, parallel=false, sample_size=64)" for path in paths
    )
    db.execute(f"""
    COPY (
      WITH parsed AS (
        SELECT src, line,
          EventDescription = 'Signal GSM < 30%' AS target,
          stamp(EventStartDate, EventStartTime) AS t0,
          stamp(EventEndDate, EventEndTime) AS t1,
          duration(TotalDuration) AS reported,
          coord(StartLongLat,1) AS x0, coord(StartLongLat,2) AS y0,
          coord(EndLongLat,1) AS x1, coord(EndLongLat,2) AS y1
        FROM ({reads})
      ), checked AS (
        SELECT *, date_diff('second',t0,t1)::INT AS seconds,
          plausible(x0,y0) AS a, plausible(x1,y1) AS b,
          CASE WHEN a AND b THEN 12742 * asin(sqrt(
            sin(radians(y1-y0)/2)^2 + cos(radians(y0))*cos(radians(y1))*sin(radians(x1-x0)/2)^2))
          END AS km FROM parsed
      )
      SELECT *, km*3600/nullif(seconds,0) AS kph,
        coalesce(kph > 200, false) AS jump,
        coalesce(target AND seconds > 0, false) AS valid,
        CASE WHEN a THEN x0 WHEN b THEN x1 END AS lon,
        CASE WHEN a THEN y0 WHEN b THEN y1 END AS lat
      FROM checked
    ) TO 'parsed_{index}.parquet' (COMPRESSION ZSTD)
    """)
db.execute("CREATE VIEW p AS FROM 'parsed_*.parquet'")
for item in records("""SELECT src, count(*) AS n, min(t0)::date AS first_day,
                       max(t0)::date AS last_day FROM p GROUP BY src"""):
    manifest[item.pop("src") - 1].update(item)
save("manifest.json", manifest)
audit = records("""
SELECT count(*) AS raw, countif(valid) AS accepted,
 countif(NOT target) AS other, countif(seconds IS NULL) AS invalid_time,
 countif(seconds=0) AS zero, countif(seconds<0) AS reversed,
 countif(reported IS DISTINCT FROM seconds) AS mismatches,
 min(least(x0,x1)) AS west, max(greatest(x0,x1)) AS east,
 min(least(y0,y1)) AS south, max(greatest(y0,y1)) AS north,
 countif(x0 IS NULL OR y0 IS NULL) AS missing_start,
 countif(x1 IS NULL OR y1 IS NULL) AS missing_end,
 countif(valid AND NOT a AND b) AS fallback,
 countif(valid AND lon IS NULL) AS unlocated, countif(valid AND jump) AS jumps,
 countif(valid AND lon IS NOT NULL) AS mapped,
 countif(valid AND date_trunc('hour', t0) < date_trunc('hour',t1 - INTERVAL 1 SECOND)) AS cross_hour,
 countif(valid AND t0::date < (t1 - INTERVAL 1 SECOND)::date) AS cross_day,
 countif(seconds>=86400) AS long_events, max(seconds) AS longest,
 min(t0) AS earliest, max(t1) AS latest,
 sum(seconds) FILTER(valid AND lon IS NOT NULL) AS mapped_seconds FROM p
""")[0]
print(audit)
save("audit.json", audit)
db.execute("""COPY (FROM p WHERE NOT valid OR lon IS NULL)
 TO 'quarantine.parquet' (COMPRESSION ZSTD)""")
