"""Build in isolation so a failed stage cannot corrupt the previous demo."""
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import duckdb

here = Path(__file__).resolve().parent
data = here.parent / "data"
output = data / "processed"
with TemporaryDirectory(dir=data) as tmp:
    env = dict(os.environ, GSM_OUTPUT=str(Path(tmp) / "next"), OPENBLAS_NUM_THREADS="1")
    for stage in sorted(here.glob("0*.py")):
        print(stage.name, flush=True)
        subprocess.run([sys.executable, str(stage)], env=env, check=True)
    new = Path(env["GSM_OUTPUT"])
    audit = json.loads((new / "audit.json").read_text())
    for name in ["timeline", *[f"total{i}" for i in range(5, 9)]]:
        table = duckdb.read_parquet(str(new / f"{name}.parquet"))
        if table.aggregate("sum(n), sum(secs)").fetchall()[0] != (audit["mapped"], audit["mapped_seconds"]):
            raise ValueError(f"Totals disagree in {name}")
    if output.exists():
        output.rename(Path(tmp) / "previous")
    try:
        new.rename(output)
    except OSError:
        previous = Path(tmp) / "previous"
        if previous.exists():
            previous.rename(output)
        raise
