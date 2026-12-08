#!/usr/bin/env python3
"""Setup local Ollama model with dry-run and apply modes."""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
LIB = ROOT / "scripts" / "lib"
if str(LIB) not in sys.path:
    sys.path.insert(0, str(LIB))

from local_model_probe import ollama_tags, probe_gpu, ram_total_gb  # noqa: E402
from local_resources import ollama_up  # noqa: E402
from recommend_local_model import recommend  # noqa: E402


def run_cmd(cmd: list[str], dry_run: bool = False) -> int:
    """Run a command; in dry-run mode just print it."""
    cmd_str = " ".join(cmd)
    if dry_run:
        print(f"[dry-run] {cmd_str}")
        return 0
    try:
        proc = subprocess.run(cmd, cwd=ROOT, check=False)
        return proc.returncode
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Setup local Ollama model")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Actually run the commands (default: dry-run)",
    )
    parser.add_argument(
        "--model",
        type=str,
        help="Override recommended model tag",
    )
    args = parser.parse_args()

    dry_run = not args.apply
    mode = "dry-run" if dry_run else "apply"
    print(f"Local model setup ({mode} mode)")
    print("=" * 50)

    # Probe hardware
    vram_mib, gpu_name, _ = probe_gpu()
    ram_gb = ram_total_gb()
    ollama_status = "up" if ollama_up() else "down"

    print(f"GPU: {gpu_name or 'no discrete GPU'}" + (f", {vram_mib} MiB VRAM" if vram_mib else ""))
    print(f"System RAM: {ram_gb} GB" if ram_gb else "System RAM: unknown")
    print(f"Ollama: {ollama_status}")
    print()

    if ollama_status == "down":
        print("ERROR: Ollama not reachable at 127.0.0.1:11434", file=sys.stderr)
        print("Install Ollama from https://ollama.com and ensure it is running.", file=sys.stderr)
        return 1

    # Get recommendation
    rec = recommend(vram_mib=vram_mib, gpu_name=gpu_name, ram_gb=ram_gb, force_ollama="up")
    primary = args.model or rec.primary
    custom_name = rec.custom_name
    modelfile = rec.modelfile
    num_ctx = rec.num_ctx

    print(f"Recommended tier: {rec.tier}")
    print(f"Primary model: {primary}")
    print(f"Custom model: {custom_name}")
    print(f"Context length: {num_ctx}")
    print(f"Modelfile: {modelfile}")
    print()

    # Check if modelfile exists
    modelfile_path = ROOT / modelfile
    if not modelfile_path.is_file():
        print(f"ERROR: Modelfile not found: {modelfile_path}", file=sys.stderr)
        return 1

    # Check what's already pulled
    tags = ollama_tags()
    actions = []

    if primary not in tags and primary.split(":")[0] not in tags:
        actions.append(("pull", f"ollama pull {primary}"))
    else:
        print(f"✓ Model {primary} already available")

    # Check if custom model exists
    if custom_name in tags:
        print(f"✓ Custom model {custom_name} already exists")
    else:
        actions.append(("create", f"ollama create {custom_name} -f {modelfile}"))

    print()
    if not actions:
        print("All set! No actions needed.")
        return 0

    print(f"Actions to perform ({len(actions)}):")
    for i, (action_type, cmd) in enumerate(actions, 1):
        print(f"  {i}. [{action_type}] {cmd}")
    print()

    if dry_run:
        print("Dry-run complete. Run with --apply to execute.")
        return 0

    # Execute actions
    for action_type, cmd in actions:
        parts = cmd.split()
        print(f"Running: {cmd}")
        ret = run_cmd(parts, dry_run=False)
        if ret != 0:
            print(f"ERROR: Command failed with exit code {ret}", file=sys.stderr)
            return ret

    print()
    print("Setup complete!")
    print(f"Use model '{custom_name}' in Cursor/Cline with base URL http://127.0.0.1:11434/v1")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
