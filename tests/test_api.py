from datetime import date, timedelta
import unittest

from fastapi.testclient import TestClient
from backend.main import app


class Service(unittest.TestCase):
    def setUp(self):
        self.http = TestClient(app)
        self.info = self.http.get("/api/overview").json()
        self.end = date.fromisoformat(self.info["days"][-1][0])
        self.args = dict(start=self.end-timedelta(days=6), end=self.end)

    def test_filters(self):
        expected = sum(d[1] for d in self.info["days"][-7:])
        for r in range(5, 9):
            result = self.http.get("/api/cells", params={**self.args, "res": r}).json()
            self.assertEqual(sum(row[1] for row in result), expected)
        box = dict(west=2, east=4, north=37, south=36)
        subset = self.http.get("/api/cells", params={**self.args, **box}).json()
        self.assertTrue(0 < sum(row[1] for row in subset) < expected)
        cell = max(subset, key=lambda row: row[1])[0]
        rows = self.http.get(f"/api/segments/{cell}", params=self.args).json()
        self.assertTrue(rows[0]["file"].endswith(".csv"))
        self.assertEqual(len(self.http.get("/api/forecast").json()["dates"]), 28)

    def test_bad_input(self):
        for changes in [dict(res=4), dict(south=0), dict(end="2020-01-01")]:
            self.assertEqual(self.http.get("/api/cells", params={**self.args, **changes}).status_code, 422)
        self.assertEqual(self.http.get("/api/segments/bad", params=self.args).status_code, 422)
