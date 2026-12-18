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
        self.assertEqual(len(data["cells"]), 10)
        for f in [data["fleet"], *data["cells"].values()]:
            self.assertEqual(f["mae"], min(f["ols"], f["naive"]))
            self.assertEqual(len(f["prediction"]), 7)
            for lo, point, hi in f["prediction"]:
                self.assertTrue(0 <= lo <= point <= hi)
