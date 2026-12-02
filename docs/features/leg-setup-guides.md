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
