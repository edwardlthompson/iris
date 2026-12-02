# Leg Setup Guides

Every leg in Iris runs headless on the host CLI — no desktop window needs to stay open.

## OpenAI Codex (`codex`)
- **Link:** https://github.com/openai/codex
- **Install:** `npm install -g @openai/codex`
- **Auth:** `codex login` (ChatGPT Plus/Pro) or set `OPENAI_API_KEY=sk-...`
- **Verify:** `codex --version`

## OpenCode + DeepSeek (`opencode`) — Recommended for DeepSeek
- **Link:** https://opencode.ai
- **Install:** `npm install -g opencode-ai`
- **Auth:** Set `DEEPSEEK_API_KEY=sk-...`
- **Verify:** `opencode --version` (Iris uses `opencode acp`)

## Aider + DeepSeek (`aider`)
- **Link:** https://aider.chat
- **Install:** `pip install aider-chat`
- **Auth:** Set `DEEPSEEK_API_KEY=sk-...`
- **Verify:** `aider --version`

## Cline CLI + DeepSeek (`cline`)
- **Link:** https://cline.bot
- **Install:** `npm install -g cline`
- **Auth:** Set `DEEPSEEK_API_KEY=sk-...`
- **Verify:** `cline --version`

## Claude Code (`claude`)
- **Link:** https://claude.ai/code
- **Install:** `npm install -g @anthropic-ai/claude-code`
- **Auth:** `claude login`

## Cursor (`cursor`)
- **Link:** https://cursor.com
- **Auth:** Sign in via Cursor CLI

## Antigravity (`antigravity`)
- **Link:** https://antigravity.google
- **Auth:** Sign in via Antigravity CLI

## Grok Build (`grok`)
- **Link:** https://x.ai
- **Auth:** Set `XAI_API_KEY=...`

## Acceptance criteria

- 🔲 Each leg section lists a working install command, the auth method, and a verify command
- 🔲 Verify commands print a version on a machine where the CLI is installed
- 🔲 Links point to the vendor's current install or docs page

## Smoke scenario

1. _Given_ a clean shell with a leg's CLI installed by the listed command
2. _When_ the user runs the listed verify command
3. _Then_ it prints a version and exits 0

## Container map

| Layer | Path |
|-------|------|
| Guide | `docs/features/leg-setup-guides.md` |
| Leg commands | `packages/host/src/legs.ts` |

## Tests

- Automated: no — this is reference documentation; the commands it lists depend on third-party CLIs and accounts.
- Coverage: the spec contract check and the command-parity check.

## Fallback validation

- Why tests are not feasible: the guide documents third-party CLIs and API keys that CI cannot install or authenticate; the spec check covers structure only.
- Command: `python3 scripts/lib/feature_spec.py` and `node scripts/check-command-parity.mjs`
