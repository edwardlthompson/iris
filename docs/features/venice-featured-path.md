# Iris Featured Path: Venice + LiteLLM + OpenCode

**One credit pool. One agent. Frontier quality without juggling subscriptions.**

## Why This Setup

- **One credit pool:** Top up Venice once to access Claude, Gemini, Grok, DeepSeek V4/V4.1, Qwen, GLM 5.x, Kimi, MiniMax, and more.
- **0% gateway tax:** Venice charges published rates and self-hosted LiteLLM adds zero percentage markup.
- **Real usage dial:** LiteLLM tracks actual spend, budgets, and per-model usage for Iris.
- **Privacy-friendly:** Keys remain local on your machine (`VENICE_API_KEY`, `LITELLM_MASTER_KEY`). All steps are reversible.
- **Daily rankings:** Iris refreshes coding, agentic, and overall rankings from [LLMBenchmark.ai](https://llmbenchmark.ai/leaderboard) (free, no API key, CC BY 4.0).

## 3-Step Quickstart

### 1. Create a Venice API Key
- Sign in at [venice.ai](https://venice.ai) and follow [Generate API Key](https://docs.venice.ai/guides/getting-started/generating-api-key).
- Optional referral info (never required): [Venice Referral Program](https://veniceaihelp.zendesk.com/hc/en-gb/articles/4530102972447-Venice-Referral-Program-How-does-it-work).
- Set `VENICE_API_KEY` on your host machine (never commit keys to git).

### 2. Start Local LiteLLM Proxy
Save as `config.yaml` (or generate via `buildLiteLlmVeniceConfig()` in `packages/host/src/venice-featured.ts`):

```yaml
model_list:
  - model_name: venice/*
    litellm_params:
      model: openai/*
      api_base: https://api.venice.ai/api/v1
      api_key: os.environ/VENICE_API_KEY

general_settings:
  master_key: os.environ/LITELLM_MASTER_KEY
```

Run:
```bash
litellm --config config.yaml
```
Docs: [LiteLLM Proxy Quick Start](https://docs.litellm.ai/docs/proxy/quick_start) · [LiteLLM Configs](https://docs.litellm.ai/docs/proxy/configs)

### 3. Connect OpenCode
Install OpenCode (`npm install -g opencode-ai` or [opencode.ai](https://opencode.ai)) and point `opencode.json` at LiteLLM:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "litellm": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "LiteLLM",
      "options": {
        "baseURL": "http://localhost:4000/v1"
      }
    }
  }
}
```

Docs: [OpenCode](https://opencode.ai/docs) · [Venice + OpenCode](https://docs.venice.ai/guides/integrations/opencode) · [LiteLLM + OpenCode](https://docs.litellm.ai/docs/tutorials/opencode_integration)
