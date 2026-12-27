# Spec: Evaluate Freefall and Opensky for Iris (BL-9)

Status: evaluation complete on 2026-12-26. Recommendation: do not integrate either project now.

## Goal

Decide whether either open-source desktop computer-use agent, Freefall or Opensky, should become an optional part of Iris, the "one-stop AI hub" in BL-9. No code is integrated without the owner's yes.

## Trigger / users

Row #193, reactivated from the backlog on 2026-12-26. The owner decides. Any model that can act on this PC falls under Iris's guardian rules, so both projects are judged against the same bar.

## How this was checked

- The facts come from the projects' own pages, read on 2026-12-26 through a web-fetch subagent.
  - Freefall: github.com/walidboulanouar/freefall (README, releases, commit log), walidboulanouar.github.io/freefall, and its "what leaves your computer" page.
  - Opensky: github.com/saadkamal/opensky (README, LICENSE, SECURITY.md, releases, commit log, docs/local.md, docs/commands.md).
- Not read: Opensky's docs/cli.md and docs/linux.md. Its CLI transports and Linux details are therefore unknown.
- Search results and third-party directories were used only to find the projects. Their figures (stars, dates, commentary) are not relied on, except where marked.
- Nothing was downloaded, installed or run on this PC. The owner's download approval covers test files that are deleted afterwards, so a trial install is outside this row.
- Correction to row #193: it described Opensky's local mode as "Ollama/Whisper". Opensky's docs say its built-in local mode does not need Ollama.

## Findings

| Point | Freefall | Opensky |
| ----- | -------- | ------- |
| Licence | MIT | MIT |
| Supported platforms | macOS 14 or later, Apple silicon only | macOS (Apple silicon), Windows x64, Linux x64 |
| Preview or limited | Windows and Linux x86_64 are preview. Live mode is off by default. The Linux stop methods differ. | Linux needs extra desktop tools. KDE and COSMIC on Wayland are unsupported. |
| Local AI option | Planner default unclear from the pages read. Local servers are one provider option. | Built-in local mode (Mac and Windows only): Qwen3-VL 2B for vision, bundled Whisper for speech, one-time 1.9 GB download, no Ollama needed. |
| What leaves the PC by default | Screen frames (whole display unless Private mode) go to the planner and decision model. Target-app accessibility text goes to the planner. Push-to-talk audio goes to OpenAI transcription. With an OpenAI key saved, clicks and most typed text go to OpenAI for safety checks. | Hosted routes send text and screenshots to the provider the owner picks. The default AI is not stated. |
| Dry-run | The CLI defaults to dry-run, and acting needs `--live` plus a confirmation. MCP with no app connected is dry-run only. The macOS app defaults to a Background mode, which the pages read do not describe. | No dry-run mode found. |
| Kill switch | Two Esc presses within one second stop all runs. MCP has `freefall_stop`. Linux has a stop command, a bound key or SIGUSR1. | Stop button or tray, Esc, spoken Stop, or quit. A click or keystroke already delivered cannot be undone. |
| Confirmations | Sends, deletes, payments, credentials, quitting apps and closing windows. Logins, signatures and payments always prompt. Passwords are never read. | The new-setup default asks before risky steps (paying, sending, deleting). The alternatives are to confirm every click and keystroke, or never. An unanswered prompt counts as "no" after 24 seconds. |
| Integration surface | MCP server over stdio (`freefall mcp`) and HTTP (127.0.0.1:8766, token in `FREEFALL_MCP_TOKEN`). Nine tools. The HTTP token grants screen access. | No MCP server or API in the pages read. Transports unstated. |
| Signing | Mac app not notarized. Windows and Linux builds unsigned. | Mac and Windows installers code-signed, per the releases page. Linux not stated. |
| Latest release, last commit (as read 2026-12-26) | v0.3.1, 23 Dec 2026. Last commit 25 Dec 2026. | v0.9.17, 26 Dec 2026. Last commit 26 Dec 2026. |
| Stars and issues (as read) | 43.8k on the repo page. Third-party listings show 7.8k to 16.8k; not reconciled. | 8.6k stars and 23 open issues. |
| Telemetry | None stated. | Not stated. |

## Fit with Iris

- **Licence.** Both are MIT, and Iris's LICENSE is MIT. Neither licence blocks integration.
- **Integration surface.** Freefall's MCP server fits a host that routes tool calls. Opensky documents no MCP server or API in the pages read, so an integration would drive its interface with no contract to test against.
- **Windows.** This PC runs Windows. Freefall's Windows support is preview. Opensky ships signed Windows installers and a built-in local mode for Windows.
- **Data leaving the PC.** Opensky's local mode keeps screen and audio on the PC after its one-time model download. Freefall sends screen frames to its planner and decision model by default, and its planner default is unclear from the pages read.
- **Guardian rules.** Both projects warn that models can misread requests or follow instructions planted in page content. Freefall's dry-run default, its explicit `--live` switch and its Esc-twice stop are closer to Iris's guardian policy. Opensky has no dry-run mode, and its unanswered prompts count as "no" after 24 seconds.
- **Supply chain.** Freefall's Mac app is not notarized, and its Windows and Linux builds are unsigned. Opensky's Mac and Windows installers are signed.

## Recommendation

1. Integrate neither project now.
2. If the owner wants a trial, start with Freefall's MCP dry-run on Windows. With no desktop app connected it can only dry-run, so it cannot act on the screen. Its Windows support is preview, so expect gaps.
3. Opensky is the more usable app on this PC today. Without a documented interface it is a poor fit for the host.
4. Revisit when Freefall's Windows support leaves preview, or when Opensky documents an API or MCP surface.

## Acceptance checks (for any future integration)

- Dry-run is the default. A live action needs an explicit flag and the owner's approval.
- The stop control halts the agent within one second, tested on Windows.
- Every action the agent takes is logged by the host and shown on the phone.
- Screen content leaves the PC only through a route the owner has configured, and that route is shown before use.
- Installers are checked against a signature or a pinned SHA-256 before they run.
- The guardian rules cover computer actions, with an approval for each action class.
- Tests are written first, including one that a dry-run cannot click.

## Assumptions (flagged)

- The facts were read from the projects' pages on 2026-12-26. They were not reproduced on this PC.
- Star counts, release dates and commit dates are as shown that day.
- A third-party directory says Opensky's Electron base uses more idle memory. That is unverified and not relied on.

## Open questions

- Does the owner want a dry-run trial of Freefall on this PC? That is the owner's decision.

## Validation

This is a docs-only evaluation. CLAUDE.md's test-first rule covers feature tasks, and this is not one, so no test is added. The checks run are `check-markdown-tables`, `check-file-encoding` and `check-readme-health` from the docs skill.

## Files likely touched (only if integration is approved later)

- packages/host/src/ (an MCP client or adapter)
- apps/phone/www/ (an approval UI for computer actions)
- docs/features/ (a feature doc is required before any feature work)
