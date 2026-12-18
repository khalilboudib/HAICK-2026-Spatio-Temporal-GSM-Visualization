"""Build in isolation so a failed stage cannot corrupt the previous demo."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

here = Path(__file__).resolve().parent
data = here.parent / "data"
output = data / "processed"
with TemporaryDirectory(dir=data) as tmp:
    env = dict(os.environ, GSM_OUTPUT=str(Path(tmp) / "next"), OPENBLAS_NUM_THREADS="1")
    for stage in sorted(here.glob("0*.py")):
        print(stage.name, flush=True)
        subprocess.run([sys.executable, str(stage)], env=env, check=True)
    if output.exists():
        output.rename(Path(tmp) / "previous")
    Path(env["GSM_OUTPUT"]).rename(output)
