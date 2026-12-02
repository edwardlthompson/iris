---
description: "Verify before merge"
---
# Verify before merge

Read and execute each sub-command in order. After each step, summarize pass/fail before continuing.

1. Read /docs — execute fully
2. Read /gates — execute fully
3. Read /ci — execute fully (skip if nothing pushed yet)

4. Independent verifier — a fresh-context reviewer that cannot edit tests. It reads the diff and the test files, runs the suite, and reports pass/fail. It must not change any test to make it pass.
5. Authz and payments (web and node) — two-account ownership test; server-side role check on every mutating route; payments verified on the server, never from the client.
6. Container context — if a Dockerfile exists, confirm a `.dockerignore` excludes `.env*`, credential files and agent config (`docs/REPO_HYGIENE.md`).

Extra instructions from the user: $ARGUMENTS

Begin now.
