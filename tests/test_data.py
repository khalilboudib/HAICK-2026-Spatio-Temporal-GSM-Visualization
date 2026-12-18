import json
from pathlib import Path
import unittest

import duckdb
import h3

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/processed"


class Conservation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.audit = json.loads((DATA / "audit.json").read_text())
        cls.db = duckdb.connect(config={"threads": 4})

    def query(self, query):
        return self.db.execute(query.replace("@", str(DATA))).fetchone()

    def test_sources(self):
        files = json.loads((DATA / "manifest.json").read_text())
        self.assertEqual(len(files), len(list((ROOT / "data/raw/reports").glob("*/*.csv"))))
        self.assertEqual(sum(f["n"] for f in files), self.audit["raw"])
        self.assertEqual(self.query("SELECT count(*) FROM '@/quarantine.parquet'")[0],
                         self.audit["raw"] - self.audit["mapped"])

    def test_conservation(self):
        expected = (self.audit["mapped"], self.audit["mapped_seconds"])
        for name in ["timeline"] + [f"total{i}" for i in range(5, 9)]:
            self.assertEqual(self.query(f"SELECT sum(n),sum(secs) FROM '@/{name}.parquet'"), expected)
        self.assertEqual(self.query("SELECT count(*),sum(seconds) FROM '@/events_*.parquet'"), expected)
        self.assertEqual(self.query("SELECT min(secs)>0 AND max(secs)<=3600 FROM '@/hours_*.parquet'"), (True,))

    def test_actual_long_event_and_h3(self):
        row = self.query("""SELECT seconds,reported,if(fallback,y1,y0),if(fallback,x1,x0),
            h5,h6,h7,h8 FROM '@/events_*.parquet' ORDER BY seconds DESC LIMIT 1""")
        self.assertGreater(row[0], 86400)
        self.assertEqual(row[0], row[1])
        for r, cell in enumerate(row[4:], 5):
            self.assertEqual(h3.latlng_to_cell(row[2], row[3], r), hex(cell)[2:])

    def test_forecasts(self):
        data = json.loads((DATA / "forecast.json").read_text())
        self.assertEqual(data["supportDays"], 84)
        self.assertGreater(len(data["cells"]), 0)
        self.assertLessEqual(sum(c["starts"] for c in data["cells"].values()), data["fleet"]["starts"])
        for region in [data["fleet"], *data["cells"].values()]:
            self.assertTrue(0 <= region["flags"] <= region["starts"])
            for f in (region, region["hours"], region["minutes"]):
                scores = {"Weekday OLS": f["ols"], "Seasonal naïve": f["naive"], "Extra Trees": f["trees"]}
                self.assertEqual(f["mae"], min(scores.values()))
                self.assertEqual(f["mae"], scores[f["method"]])
                self.assertEqual(len(f["history"]), 21)
                self.assertEqual(len(f["prediction"]), 7)
                for (lo, point, hi), base, surge in zip(f["prediction"], f["reference"], f["surge"], strict=True):
                    self.assertTrue(0 <= lo <= point <= hi)
                    self.assertEqual(surge, point >= 1.25 * base and point - base > f["mae"])

    def test_forecast_inputs(self):
        data = json.loads((DATA / "forecast.json").read_text())
        last = data["dates"][-8]
        # Reconcile the latest history points directly to the interval and hour ledgers.
        for key in [None, *list(data["cells"])[:2]]:
            region = data["cells"][key] if key else data["fleet"]
            condition = f"AND h5={h3.str_to_int(key)}" if key else ""
            starts, hours = self.query(f"""
                SELECT sum(n), sum(secs)/3600 FROM '@/hours_*.parquet'
                WHERE bucket::DATE = DATE '{last}' {condition}
            """)
            minutes, = self.query(f"""
                SELECT median(seconds)/60 FROM '@/events_*.parquet'
                WHERE t1::DATE = DATE '{last}' {condition}
            """)
            self.assertEqual(starts, region["history"][-1])
            self.assertAlmostEqual(hours, region["hours"]["history"][-1], delta=0.00051)
            self.assertAlmostEqual(minutes, region["minutes"]["history"][-1], delta=0.00051)

    def test_archive_and_carry_over(self):
        last, = self.query("SELECT max(day)::DATE FROM '@/anomalies.parquet'")
        expected = self.query(f"""SELECT sum(n),sum(secs),sum(flagged)
          FROM '@/timeline.parquet' WHERE bucket::DATE <= DATE '{last}'""")
        for r in range(5, 9):
            actual = self.query(f"SELECT sum(n),sum(secs),sum(flagged) FROM '@/archive{r}.parquet'")
            self.assertEqual(expected, actual)
        # Independently clip all original mapped intervals to an hour with carry-over.
        self.assertEqual(self.query("""
          WITH peak AS (
            SELECT bucket,n,secs FROM '@/timeline.parquet'
            WHERE hour(bucket)=0 ORDER BY secs DESC LIMIT 1
          )
          SELECT countif(t0>=bucket)=n,
                 sum(date_diff('second', greatest(t0,bucket),
                    least(t1,bucket+INTERVAL 1 HOUR)))=secs
          FROM '@/events_*.parquet', peak
          WHERE t0 < bucket+INTERVAL 1 HOUR AND t1>bucket
          GROUP BY n,secs
        """), (True, True))
