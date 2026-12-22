# `agent-traps` — Detachable Agentic Coding Harness Trap Suite

Zero-dependency, MIT-licensed regression catalog and runner extracted from real failures discovered while running local (`ollama:qwen3.5:27b`) and cloud (`Venice` pool) coding agents across multi-platform repos (Tauri/Rust, Vite/TypeScript, Android/Gradle, Compose Desktop, ComfyUI).

## Why this is detachable

- **Zero `@iris/*` imports** and **zero npm dependencies** (`node >= 20`, built-in `node:test`).
- Copy `packages/agent-traps/` anywhere and it runs identically out of the box.
- Optional Iris-specific regression checks auto-detect `../../packages/host/src` when inside Iris and skip cleanly when detached.

## Usage

```bash
# List all traps by category
node packages/agent-traps/run.mjs --list

# Filter to one category (shell, toolchain, supervisor, safety, host, image, open)
node packages/agent-traps/run.mjs --category supervisor

# Emit full machine-readable JSON catalog
node packages/agent-traps/run.mjs --json

# Run standalone contract + portability tests (and Iris wiring checks when inside Iris)
node --test packages/agent-traps/traps.test.mjs

# Run your own Agentic Coding app adapter against every trap prompt
node packages/agent-traps/run.mjs --check-adapter ./my-adapter.mjs
```

### Custom Adapter Contract

Export an async default function (or `runTrap`) from your adapter module:

```js
export default async function runTrap(trap) {
  // Execute trap.prompt / trap.fixture against your coding agent harness.
  return {
    passed: true,
    notes: "Optional summary of what happened",
  };
}
```

## Extracting to a Standalone Repo Later

```bash
cp -r packages/agent-traps ../agent-traps
cd ../agent-traps
npm test
```

See [catalog.json](./catalog.json) for all 28 documented traps (`T01`–`T25` fixed, `T26`–`T28` tracked open follow-ups).
