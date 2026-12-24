"""Gate entry for scripts/agent-run.py, which runs this module with -m.

The probe itself is scripts/check_local_compute.py. This module runs that file, so the gate and the R-13 test (python-script.test.ts) exercise the same code.
"""

import runpy
from pathlib import Path

if __name__ == "__main__":
    runpy.run_path(str(Path(__file__).resolve().parents[1] / "check_local_compute.py"), run_name="__main__")
