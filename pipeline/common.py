import os
import json
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("GSM_OUTPUT", ROOT / "data" / "processed"))
OUT.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 4, "memory_limit": "2GB"})


def save(name, data):
    (OUT / name).write_text(json.dumps(data, indent=2, default=str) + "\n")


def records(sql):
    result = db.execute(sql)
    names = [col[0] for col in result.description]
    return [dict(zip(names, row)) for row in result.fetchall()]
