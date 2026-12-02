---
name: modern-web-guidance
description: Check web code for legacy patterns with Chrome's Modern Web Guidance legacy-scan, then modernize with its guides. Use when asked to modernize, check for legacy patterns, or review a web child project's frontend.
disable-model-invocation: false
---

# Modern Web Guidance (web children)

Offered to web child projects. Iris itself keeps its phone shell in `apps/phone/www` and does not run this on every change.

## Install (once per child project)

```bash
npx modern-web-guidance@latest install
```

Needs Node.js 22 or later. The installer is an interactive wizard. Update later with `npx modern-web-guidance@latest update`.

## Scan

```bash
npx modern-web-guidance legacy-scan <path>
```

Chrome's docs also mention `--json` for machine-readable output; check the CLI's help before relying on it (the README does not document flags).

## What the scan does and does not cover

- It checks only the high-confidence subset of about 20% of the guides (forms and UI, dialogs and controls, CSS, security). Examples: `scrollHeight` textarea hooks, CDN scripts with no SRI.
- It is local parsing only, with no model calls. It has no `--fix` mode, on purpose.
- The rest of the guides are for the agent to look up while it works.

## How to act on findings

1. Run the scan and read each match with its surrounding code.
2. Drop false positives against the match's keep/drop rule.
3. Report the verified findings. Propose a plan first when the user asks for one.
4. For each edit, fetch the guide with `npx modern-web-guidance retrieve <guide-id>`, refactor, then re-run `legacy-scan` on the changed files and run the project's tests.

## Licence

Software is Apache-2.0. Guide content is CC-BY 4.0 and some of it derives from MDN and W3C, WHATWG and IETF specs; keep attribution if you copy guide text.
