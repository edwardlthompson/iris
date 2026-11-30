# Iris

![MIT](https://img.shields.io/badge/license-MIT-2ea043?style=flat-square)
![Template](https://img.shields.io/badge/template-1.13.2-0969da?style=flat-square)
![FOSS](https://img.shields.io/badge/FOSS-no_tracking-656d76?style=flat-square)
[![CI](https://img.shields.io/github/actions/workflow/status/edwardlthompson/iris/ci.yml?style=flat-square&label=CI)](https://github.com/edwardlthompson/iris/actions/workflows/ci.yml)
[![Pages demo](https://img.shields.io/badge/Pages-demo-0969da?style=flat-square)](https://edwardlthompson.github.io/iris/)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/edwardlthompson/iris/badge)](https://securityscorecards.dev/viewer/?uri=github.com/edwardlthompson/iris)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/14564/badge)](https://www.bestpractices.dev/projects/14564)
![AGENT](https://img.shields.io/badge/AGENT-2ea043?style=flat-square)
![HUMAN](https://img.shields.io/badge/HUMAN-0969da?style=flat-square)
![ADB](https://img.shields.io/badge/ADB-bf8700?style=flat-square)
![AUTO](https://img.shields.io/badge/AUTO-656d76?style=flat-square)
![web](https://img.shields.io/badge/web-stack-646cff?style=flat-square)
![python](https://img.shields.io/badge/python-stack-3776AB?style=flat-square)
![android](https://img.shields.io/badge/android-stack-3DDC84?style=flat-square)

**Self-hosted phone remote for coding agents, with cost-aware routing.** The host runs on your computer and does not need an editor window open. The Android app and the PWA are the screens you use from anywhere.

## Pitch

Your coding agents already live on your desk. Iris puts a phone remote on them — and a cost-aware router in front of every prompt.

Drive Claude Code, Cursor, Antigravity, and Grok Build from your pocket. Cursor, Antigravity, and Grok Build run through their own command-line tools over ACP, so no editor window has to stay open. Iris runs on *your* machine, pairs over LAN first (Tailscale and tunnels as fallback), and shows the dollar estimate *before* you send. No Iris account. No hosted backend. MIT FOSS, no tracking.

When you opt into pool topology, `chrysaor` fronts LiteLLM on `127.0.0.1` only. Pool keys never sit in Iris. Caps are counted locally. Routing stays transparent: leg, model, effort, estimate — one tap to override.

## Why Iris

- **No editor windows to keep open** — Cursor, Antigravity, and Grok Build each run as a command-line process for one turn, and the process ends when the turn does. The desktop app and the Windows tray are optional shells around the same host.

- **Cheapest sufficient agent** — `proteus` picks the leg that can finish without overpaying
- **Approval ladder** — Turbo, Auto, Ask, and Ultra safe, set in the chat settings. Each leg lists what its CLI cannot ask about
- **Usage and limits** — each turn shows the tokens and cost its CLI reports. A leg that hits a plan limit is parked, and routing skips it until the limit clears
- **Stop** — the phone's Stop ends a command-line run or a Claude run in progress, and a run left behind by a host that stopped is ended on the next start
- **Cost chip before send** — dollars and tokens labelled as estimates, always paired
- **Direct or pool** — per-repo topology; subscriptions work as-is, pools are opt-in
- **ACP unlock** — one adapter reaches many headless CLIs
- **E2EE pairing** — host never listens publicly
- **Ledger that learns** — estimate-versus-actual calibration over time
- **Degrade, never strand** — every dependency has a fallback; threads stay resumable

## Legs

Each leg is a way Iris runs a prompt. The phone's routing picks the leg; the table shows what each one reports.

| Leg | How Iris runs it | Phone approvals | Usage per turn | Plan allowance left |
| --- | --- | --- | --- | --- |
| Claude Code | `claude` CLI, no window | Runs without phone approvals | Not recorded by Iris | 5-hour and weekly percentages, from Anthropic's usage endpoint |
| Cursor | `agent acp` (Cursor CLI), no window | Turbo, Auto, Ask, Ultra safe | Not reported by the CLI | Not reported by the CLI |
| Antigravity | `agy acp`, no window | Turbo, Auto, Ask, Ultra safe | Input, output, cached, and total tokens | Not reported by the CLI |
| Grok Build | `grok agent stdio`, no window | Turbo, Auto, Ask, Ultra safe | Tokens and cost | Needs Grok's own app running (`grok usage`), so Iris does not read it |

**Approval ladder** (for Cursor, Antigravity, and Grok Build):

- **Turbo (YOLO)** runs everything without asking.
- **Auto** runs reads and edits, and asks before commands, network, delete, move, and other tools.
- **Ask** (the default) runs reads and asks about the edits and commands each CLI reports. Cursor and Antigravity refuse edits in their read-only modes, so Ask does not change files on them.
- **Ultra safe** asks before every tool use the CLI reports. The CLIs do not report reads, so on Cursor and Antigravity Ultra safe is the same as Ask.

A turn that reports a plan limit parks its leg for an hour. A rate limit parks it for two minutes. Routing skips a parked leg until then.

**Setup.** The phone's Setup sheet installs and signs in each tool. **Install all** asks first, runs each installer, then signs in each tool, and checks each step on this computer. Grok's installer also puts an `agent.exe` on the PATH. Iris calls Cursor's CLI by its full path and warns when another program holds the name `agent`.

## Compare

Feature positioning against similar remotes and gateways (not an endorsement). Full competitive ledger: [Appendix E](docs/BUILD_PLAN.md#appendix-e--competitive-ledger).

<table>
  <thead>
    <tr>
      <th>Feature</th>
      <th>Iris</th>
      <th><a href="https://github.com/Suchenl/cursor-remote-lite">cursor-remote-lite</a></th>
      <th><a href="https://github.com/Remotecc-dev/remotecc">Remotecc</a></th>
      <th><a href="https://github.com/siteboon/claudecodeui">Claude Code UI</a></th>
      <th><a href="https://github.com/jainikdroid-bit/opencode-mobile">OpenCode Mobile</a></th>
      <th><a href="https://github.com/getpaseo/paseo">Paseo</a></th>
      <th><a href="https://github.com/slopus/happy">Happy</a></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Role</td>
      <td>Phone remote + cost router</td>
      <td>Cursor approvals remote</td>
      <td>Pairing remote</td>
      <td>Claude session UI</td>
      <td>OpenCode mobile</td>
      <td>Headless agent daemon</td>
      <td>Mobile agent remote</td>
    </tr>
    <tr>
      <td>Cost-aware routing (proteus)</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Transparent $ / tokens before send</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Two-stage classifier + policy gate</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Direct or pool topology (LiteLLM@localhost)</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Local spend caps (not pool-trusted)</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Ledger + estimate-vs-actual</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Quota-exhausted handoff (v1)</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Benchmark table with provenance</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Transport ladder (LAN → Tailscale → tunnel)</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>E2EE pairing / host never public</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>ACP multi-agent unlock</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Degrade, never strand</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
    </tr>
    <tr>
      <td>Self-hosted / no account</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
    </tr>
    <tr>
      <td>Phone-first UI</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td>Web UI</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#cf222e"><font color="#ffffff">No</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
    </tr>
    <tr>
      <td>Open source</td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
      <td bgcolor="#1a7f37"><font color="#ffffff">Yes</font></td>
    </tr>
    <tr>
      <td>Licence</td>
      <td>MIT</td>
      <td>MIT</td>
      <td>Unverified*</td>
      <td>Unverified*</td>
      <td>Unverified*</td>
      <td>Apache-2.0</td>
      <td>MIT</td>
    </tr>
  </tbody>
</table>

\*Licence unverified in our ledger — verify before copying. Matrix reflects public positioning as of MVP (sprints 0–13).

## How it fits

```mermaid
flowchart LR
  Phone[phone_PWA] --> Host[portunus_host]
  Host --> Proteus[proteus_router]
  Proteus --> Direct[direct_adapter]
  Proteus --> Pool[chrysaor_LiteLLM]
  Direct --> Thread[(thread_store)]
  Pool --> Thread
```

Phone UI → host daemon → `proteus` → either a direct adapter (your subscription/key) or `chrysaor` → LiteLLM on localhost. Threads land in the ledger either way.

## Quick start

TypeScript · Node 22 · pnpm workspaces · vitest · eslint + prettier · tsup · zod

```bash
pnpm install
pnpm lint
pnpm test
```

Run the host (build it first):

```bash
pnpm --filter @iris/host run build
node packages/host/dist/cli.js
```

Build the Android app (from `apps/phone`, with JDK 17 or newer; on Windows run `gradlew.bat`):

```bash
pnpm exec cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is written to `apps/phone/android/app/build/outputs/apk/debug/`.

GitHub Pages demo: https://edwardlthompson.github.io/iris/

## For agents

| Doc | Role |
|---|---|
| [`docs/STATE.md`](docs/STATE.md) | Last completed sprint, next sprint, blockers |
| [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md) | Full work order (Parts A–C + appendices) |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Choices made during sprints |
| [`docs/features/cli-legs.md`](docs/features/cli-legs.md) | Command-line legs: how each runs, the approval ladder, usage and limits, and the live check |

Read `docs/STATE.md`, then execute exactly one sprint from `docs/BUILD_PLAN.md`. Commit on `sprint/NN-slug`. Never continue into the next sprint.

## For humans

Start here, then [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`docs/START_HERE.md`](docs/START_HERE.md). In Cursor: `/tour` or `/coach`.

## License

MIT. Bootstrapped from [agent-project-bootstrap](https://github.com/edwardlthompson/agent-project-bootstrap).

## Features

- Phone remote for coding agents (Android app and PWA)
- Claude Code, Cursor, Antigravity, and Grok Build legs, with the optional pool
- Command-line legs need no editor window. Install and sign-in are checked from the phone
- Approval ladder (Turbo, Auto, Ask, Ultra safe) in the chat settings
- Per-turn usage where the CLI reports it, and routing that skips a leg at its plan limit
- A usage meter for each connected leg: Claude Code's 5-hour and weekly remaining, and what Iris ran in the last 5 h and 7 d for the others. A figure read from an app is kept with its time
- The Android back button closes an open menu first, the same as its Close button
- Stop ends a run in progress, and a leftover run is ended on the next host start
- Cost-aware routing, direct or pooled
- Self-hosted, end-to-end encrypted pairing

## Contributing

Conventional Commits. Run `pnpm lint` and `pnpm test` before opening a PR.

## Security

Report vulnerabilities privately; see `SECURITY.md`.
