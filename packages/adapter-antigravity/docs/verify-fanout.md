# /verify as a saved fan-out workflow (prototype)

Status: **prototype, not run.** Nothing here has been run inside the Antigravity App or CLI. The names come from Antigravity's Dynamic Workflows docs (https://antigravity.google/docs/dynamic-workflows/): `parallel(items, fn)` runs `fn(item)` for every item at once, `pipeline(items, fn)` runs one item at a time, and `trajectory(...)` reads earlier steps of the current conversation. Check the exact signatures in the docs before use.

## Why

`/verify` runs three independent checks: lint, typecheck and tests. They do not depend on each other, so they can run side by side. A saved workflow would run them in one parallel phase and then report, without the user waiting for each in turn.

## Sketch

```
phase "checks":
    parallel(["lint", "typecheck", "test"], run_check)
phase "report":
    collect each result; print one line per check;
    exit as failed if any check failed
```

`run_check(name)` runs the root script with pnpm (`pnpm lint`, `pnpm typecheck`, `pnpm test`) and returns the exit code and the last 40 lines of output.

## Open questions before this becomes a real script

1. The docs say the user approves each workflow script on its first run. Confirm whether a saved script re-runs without a fresh approval, as AlphaSignal reports, before promising a one-click `/verify`.
2. Parallel tests can contend for ports and the lockfile. Measure whether `pnpm test` is safe alongside `pnpm lint` on this repo.
3. `trajectory(...)` is not needed for `/verify`; leave it out unless the report should cite the agent's last steps.

## Not in scope

No change to the adapter's code. Wiring this into `packages/adapter-antigravity/src` waits for a run inside the app.
