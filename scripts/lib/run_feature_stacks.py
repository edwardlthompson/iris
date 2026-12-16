"""Run feature-gate.sh per stack in RAM-capped waves. Parent-only JSON."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from local_resources import (
    InvalidJobs,
    discover_stacks,
    recommended_stack_slots,
    schedule_waves,
)

ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPT = ROOT / "scripts" / "feature-gate.sh"


def _bash() -> str:
    if os.name == "nt":
        for base in (
            os.environ.get("ProgramFiles", r"C:\Program Files"),
            os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
        ):
            candidate = Path(base) / "Git" / "bin" / "bash.exe"
            if candidate.is_file():
                return str(candidate)
        which = shutil.which("bash")
        if which and "System32" not in which.replace("/", "\\"):
            return which
        return "bash"
    return shutil.which("bash") or "bash"


def select_stacks(discovered: list[str], only_csv: str | None = None) -> list[str]:
    raw = (only_csv if only_csv is not None else os.environ.get("FEATURE_GATE_ONLY", "")).strip()
    if not raw:
        return discovered
    wanted = {s.strip() for s in raw.split(",") if s.strip()}
    return [s for s in discovered if s in wanted]


def missing_dependency_hints(root: Path, stacks: list[str]) -> list[str]:
    hints: list[str] = []
    if "web" in stacks and (root / "examples" / "web" / "package.json").is_file():
        if not (root / "examples" / "web" / "node_modules").is_dir():
            hints.append("HINT: fresh worktree missing examples/web/node_modules — run: (cd examples/web && npm ci)")
    if "node" in stacks and (root / "examples" / "node" / "package.json").is_file():
        if not (root / "examples" / "node" / "node_modules").is_dir():
            hints.append("HINT: fresh worktree missing examples/node/node_modules — run: (cd examples/node && npm ci)")
    if "python" in stacks and (root / "examples" / "python" / "pyproject.toml").is_file():
        if not (root / "examples" / "python" / ".venv").is_dir():
            hints.append("HINT: fresh worktree missing examples/python/.venv — run: (cd examples/python && uv sync)")
    return hints


def run_child(
    stack: str,
    extra: list[str],
    env: dict[str, str],
    skip_file: Path | None = None,
) -> tuple[str, int, str, list[str]]:
    cmd = [_bash(), str(SCRIPT.relative_to(ROOT).as_posix()), "--stack", stack, "--skip-preamble", *extra]
    child_env = dict(env)
    child_env["FEATURE_GATE_CHILD"] = "1"
    if skip_file is not None:
        child_env["FEATURE_GATE_SKIP_FILE"] = str(skip_file)
    proc = subprocess.run(
        cmd,
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
        env=child_env,
    )
    out = (proc.stdout or "") + (proc.stderr or "")
    skips: list[str] = []
    if skip_file is not None and skip_file.is_file():
        skips = [ln.strip() for ln in skip_file.read_text(encoding="utf-8").splitlines() if ln.strip()]
    return stack, proc.returncode, out, skips


def main(argv: list[str] | None = None) -> int:
    extra = list(argv if argv is not None else sys.argv[1:])
    extra = [a for a in extra if a not in {"--json", "--strict"}]
    try:
        slots = recommended_stack_slots()
    except InvalidJobs as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 2
    stacks = select_stacks(discover_stacks(ROOT))
    if not stacks:
        print("WARN: no stack markers found", file=sys.stderr)
        return 0
    for hint in missing_dependency_hints(ROOT, stacks):
        print(hint, flush=True)
    waves = schedule_waves(stacks, slots)
    only = os.environ.get("FEATURE_GATE_ONLY", "").strip()
    scoped = f" only={only}" if only else ""
    print(f"Parallel stacks: {stacks} slots={slots} waves={waves}{scoped}", flush=True)
    failed: list[str] = []
    logs: dict[str, str] = {}
    all_skips: list[str] = []
    env = os.environ.copy()
    with tempfile.TemporaryDirectory(prefix="fg-skips-") as tmpdir:
        tmp_path = Path(tmpdir)
        for wave in waves:
            results: list[tuple[str, int, str, list[str]]] = []
            if len(wave) == 1:
                results.append(run_child(wave[0], extra, env, tmp_path / f"{wave[0]}.skips"))
            else:
                from concurrent.futures import ThreadPoolExecutor

                with ThreadPoolExecutor(max_workers=len(wave)) as pool:
                    futs = [
                        pool.submit(run_child, name, extra, env, tmp_path / f"{name}.skips")
                        for name in wave
                    ]
                    results = [fut.result() for fut in futs]
            for name, code, out, skips in results:
                logs[name] = out
                all_skips.extend(skips)
                if code != 0:
                    failed.append(f"{name}:{code}")
    parent_skip_file = os.environ.get("FEATURE_GATE_PARENT_SKIP_FILE", "").strip()
    if parent_skip_file and all_skips:
        Path(parent_skip_file).write_text("\n".join(all_skips) + "\n", encoding="utf-8")
    for name in stacks:
        body = logs.get(name, "")
        if body.strip():
            print(f"----- stack {name} -----")
            sys.stdout.write(body)
            if not body.endswith("\n"):
                print()
    if failed:
        print("FAIL stacks: " + ", ".join(failed), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
