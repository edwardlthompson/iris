"""Reject compromised agent-framework 1.26.1/1.26.2, denylisted npm agent CLIs, and unexpected .pth hooks."""
from __future__ import annotations

import fnmatch
import os
import re
from pathlib import Path

BAD_VERS = ("1.26.1", "1.26.2")
PKG = re.compile(r"agent[-_]framework", re.I)
VER = re.compile(r"1\.26\.[12]\b")
# npm packages on the agent-CLI denylist (malicious or typosquat agent CLIs).
NPM_DENY = (
    "@claudecode/cli",
    "zread_cli",
    "@zread/cli-",
)
NPM_FILES = (
    "package.json",
    "package-lock.json",
    "npm-shrinkwrap.json",
    "pnpm-lock.yaml",
    "yarn.lock",
)
# Unexpected startup hooks under examples (not venv site-packages noise).
PTH_SCAN = (
    Path("examples/python"),
    Path("scripts"),
)


def _scan_text(rel: str, text: str) -> list[str]:
    errors: list[str] = []
    if not PKG.search(text):
        return errors
    if VER.search(text):
        errors.append(f"{rel}: agent-framework 1.26.1/1.26.2 is denylisted (malicious PyPI)")
    return errors


def check_npm(root: Path) -> list[str]:
    """Flag denylisted npm agent CLIs in manifests and lockfiles. Prunes node_modules while walking."""
    errors: list[str] = []
    skip = {"node_modules", ".git", "dist", "build"}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in skip]
        for name in filenames:
            if name not in NPM_FILES:
                continue
            path = Path(dirpath) / name
            text = path.read_text(encoding="utf-8", errors="replace")
            rel = path.relative_to(root).as_posix()
            for bad in NPM_DENY:
                if bad in text:
                    errors.append(f"{rel}: npm package {bad} is denylisted (agent CLI)")
    return errors


def _walk_files(root: Path, skip: set[str]):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in skip]
        for name in filenames:
            yield Path(dirpath) / name


DEP_NAMES = ("pyproject.toml", "uv.lock", "Pipfile.lock")
DEP_GLOBS = ("requirements*.txt", "constraints*.txt")


def check_deps(root: Path) -> list[str]:
    errors: list[str] = []
    skip = {"node_modules", ".venv", "venv", "dist", "build", ".git"}
    for path in _walk_files(root, skip):
        name = path.name
        if name not in DEP_NAMES and not any(fnmatch.fnmatch(name, g) for g in DEP_GLOBS):
            continue
        rel = path.relative_to(root).as_posix()
        errors.extend(_scan_text(rel, path.read_text(encoding="utf-8", errors="replace")))
    return errors


def check_pth_hooks(root: Path) -> list[str]:
    """Flag tracked .pth files under examples/python or scripts (startup hooks)."""
    errors: list[str] = []
    for base in PTH_SCAN:
        folder = root / base
        if not folder.is_dir():
            continue
        for path in folder.rglob("*.pth"):
            if any(part in {".venv", "venv", "site-packages"} for part in path.parts):
                continue
            rel = path.relative_to(root).as_posix()
            errors.append(f"{rel}: unexpected .pth startup hook (review; wfx/agent-framework style)")
    return errors


def check_repo(root: Path) -> list[str]:
    return check_deps(root) + check_npm(root) + check_pth_hooks(root)


def main() -> int:
    errors = check_repo(Path.cwd())
    if errors:
        print("agent-framework denylist check failed:")
        for item in errors:
            print(f"  {item}")
        return 1
    print("agent denylist clean (no 1.26.1/1.26.2; no denylisted npm agent CLIs; no tracked .pth hooks)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
