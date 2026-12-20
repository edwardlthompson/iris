# Local models (no cloud keys)

Use a local OpenAI-compatible server so Cursor Chat or Cline can stay on this machine. The template never stores keys and never writes Cursor `settings.json`. This template repo does **not** require Ollama (maintainer declined 2026-09-10). The recipe below is for child repos and maintainers who want a local model.

Deep dive: [`docs/help/LOCAL_AGENT.md`](help/LOCAL_AGENT.md) · Troubleshooting: [`docs/help/LOCAL_TROUBLESHOOTING.md`](help/LOCAL_TROUBLESHOOTING.md) · VS Code slash twins: [`docs/help/VSCODE_COMMANDS.md`](help/VSCODE_COMMANDS.md).

## What this is (and is not)

- **Chat / inline edit** can talk to `http://127.0.0.1:11434/v1` (Ollama) or `http://127.0.0.1:1234/v1` (LM Studio).
- **Tab completion and Agent/tool quality** may still use Cursor’s own models depending on the product version. A local 7B model is not a drop-in for `/ship`.
- Do **not** set `CURSOR_API_KEY`, create OpenAI dashboard keys, or use tunnels.
- Model tags below are **recommendations** — adjust if the Ollama library renames them.

## Hardware tiers (coder agents)

| Tier | VRAM / unified | Practical models (Q4_K_M unless noted) | Suggested `num_ctx` |
|------|----------------|----------------------------------------|---------------------|
| Entry | ≤ 8 GB | `qwen2.5-coder:7b` (or 3b) | 8k–16k |
| Budget | 12–16 GB | `qwen2.5-coder:14b` | 16k–32k |
| **Sweet spot** | **24 GB** | **`qwen2.5-coder:14b`** (fits with room for context); `qwen3-coder:30b` (MoE) only with the GPU otherwise idle | **16k–32k** |
| Large | 32 GB+ free VRAM | `qwen2.5-coder:32b` (about 20 GB of weights before context) | 16k–32k |
| High | 32 GB+ | Larger MoE / denser 30–35B / 70B Q4 with offload | 64k–128k |
**24 GB card (reference, measured):** a 24 GB card rarely has more than about 19 GB free, and Windows Ollama failed to load `qwen2.5-coder:32b` there (the 19.4 GB buffer did not fit, and CPU offload ran out of commit memory). Use `qwen2.5-coder:14b`. The Legs sheet ranks only models that fit the free VRAM the probe reports. Always use a custom Modelfile — Ollama’s default `num_ctx` is far too small for agent loops.

## Probe and recommend

```bash
python3 scripts/agent-run.py check-local-compute
python3 scripts/agent-run.py recommend-model
python3 scripts/agent-run.py setup-local          # dry-run
python3 scripts/agent-run.py setup-local -- --apply   # create custom model if base is local
# or: just recommend-model / just setup-local / just local-agent

```

`ollama=up` means the loopback API responded. `/coach` may point here when that line is up.

## Ollama (preferred)

1. Install [Ollama](https://ollama.com) (local binary; no account required for localhost).
2. Pull a coder model that fits VRAM, for example `ollama pull qwen3-coder:30b` on 24 GB.
3. Create a custom model from a template Modelfile (elevated context + Anthropic-style XML tool-call SYSTEM prompt):

```bash
ollama create qwen3-coder-agent-64k -f templates/ollama/Modelfile.qwen3-coder-30b-64k

```

Other templates live under [`templates/ollama/`](../templates/ollama/). Keep the server on loopback only: **127.0.0.1:11434**.

### Server tuning (24 GB reference)

```bash
export OLLAMA_FLASH_ATTENTION=1
export OLLAMA_KV_CACHE_TYPE=q8_0
export OLLAMA_NUM_PARALLEL=1
export OLLAMA_MAX_LOADED_MODELS=1
# optional global default (Modelfile PARAMETER num_ctx still wins per model)
export OLLAMA_CONTEXT_LENGTH=65536

```

**Persist:**

| Host | Approach |
|------|----------|
| Linux systemd | Drop-in under `/etc/systemd/system/ollama.service.d/override.conf` with `Environment=` lines, then `systemctl daemon-reload && systemctl restart ollama` |
| macOS launchd | Set env in the Ollama app’s launch agent / shell profile used by the service |
| Windows | System Properties → Environment Variables for the user that runs Ollama, then restart the Ollama service/app |
**Verify:** restart Ollama, load the custom model, check `ollama ps` and server logs for Flash Attention / KV cache type. If layers spill to CPU, lower `num_ctx` or use a smaller quant.

### How Iris fits a chat into the model's window

A local model runs with a fixed window, 32,768 tokens unless `OLLAMA_CONTEXT_LENGTH` or the Modelfile says otherwise. Iris sends the 36 tool definitions (about 15,600 characters, roughly 5,000 tokens) with every request. With room kept for the reply, that leaves about 23,000 tokens for the chat itself.

- Iris asks Ollama which window the model was loaded with (`GET /api/ps`, `context_length`) and sizes the earlier chat, and the point where old tool output is cut down, to it. A model that is not loaded yet gets 32,768.
- Set `IRIS_OLLAMA_CTX` (tokens, at least 2048) in the host's environment to tell Iris the window when `/api/ps` cannot, for example behind a proxy. It does not change what Ollama loads: that is `OLLAMA_CONTEXT_LENGTH` or `num_ctx`.
- When the chat nears the window, Iris cuts the oldest tool results to their first and last lines, down to half of the limit, so the cache of a model that can reuse it is kept for the steps that follow. A file read can then run again.
- A chat remembers what the user typed and what the model answered. The lock line and the earlier chat Iris adds to every prompt are not kept.
- On a hybrid model such as Qwen 3.5, Ollama cannot reuse part of its cache: when the start of the prompt changes, or the window is full, the whole prompt is read again (13–35 s for a 32K prompt in the server log on the reference machine). A larger window (`OLLAMA_CONTEXT_LENGTH=65536`) leaves more room, but its cache takes more VRAM: check `ollama ps` and the server log after changing it.

### Cursor Settings (GUI)

1. Cursor Settings → Models.
2. Override the OpenAI-compatible base URL to `http://127.0.0.1:11434/v1`.
3. The form may refuse an empty key. **type this in the GUI** (not a secret; never commit; never put in `.env`):

```
ollama

```

4. Add the model name exactly as `ollama list` shows it (prefer the custom `*-agent-*` name). Select only that local model.

If Cursor reports a CORS error: keep Ollama on localhost; update Cursor; **do not** bind the LAN or open a tunnel.

### Cline (VS Code or Cursor)

See [`docs/help/LOCAL_AGENT.md`](help/LOCAL_AGENT.md): Provider = Ollama, model = custom name, Context Window matching `num_ctx`, Compact Prompts on when available. Template slash twins: type `/` in Cline after enabling workflows ([`VSCODE_COMMANDS.md`](help/VSCODE_COMMANDS.md)).

## LM Studio (optional)

Same GUI steps with base URL `http://127.0.0.1:1234/v1` and the same GUI dummy string.

Use **LM Studio >= 0.4.16**. Earlier builds are affected by [CVE-2026-133995](https://nvd.nist.gov/vuln/detail/CVE-2026-133995) (CVSS 9.8): an unvalidated MCP tool schema can lead to remote code execution. Keep the server on loopback only.

## Never

- GitHub Actions secrets for this path
- Copying the GUI dummy string into `.env`, `.env.example`, or `.cursor/mcp.json`
- Starting a second Ollama per `/best-of-n` worker (one server is enough)
- Making Ollama required for CI, init, or `/ship`

Broader Linux DX (caches, inotify, direnv): [`LINUX_DEV.md`](LINUX_DEV.md).
