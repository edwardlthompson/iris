# MCP recipes (opt-in)

Copy examples into gitignored `.cursor/mcp.json` only after you choose servers. FOSS allowlist: [`.cursor/mcp-allowlist.json`](../.cursor/mcp-allowlist.json). Never commit live `mcp.json` or tokens.

## Pin policy (required)

- Never use unpinned `npx -y <package>` — always `@exact.version` (malware lure: [GHSA-72xc-q3v8-7grp](https://github.com/advisories/GHSA-72xc-q3v8-7grp)).
- Do **not** install `mcp-server-github` or `@modelcontextprotocol/server-github` (deprecated / malware advisories). Use the official Docker image `ghcr.io/github/github-mcp-server:<tag>`.
- Do **not** install `zotero-mcp-server` (`0.18.1` / `0.18.2`, [MAL-2026-21771](https://www.stepsecurity.io/blog/)): those releases were compromised via a hijacked maintainer workflow and dropped macOS/Windows implants on startup, despite valid PyPI provenance.
- Keep pins in [`.cursor/mcp-allowlist.json`](../.cursor/mcp-allowlist.json) (`packages`, `images`, `banned`) in sync with the example files. Gate: `scripts/check-mcp-allowlist.sh`.

## FOSS baseline

| Server | Role | Example |
|--------|------|---------|
| `github` | Issues/PRs (Docker, pinned tag) | [`.cursor/mcp.foss.example`](../.cursor/mcp.foss.example) |
| `depsonar` | Dependency insight (`depsonar@4.1.0`) | same |

Activation: [`CURSOR_INTEGRATIONS.md`](CURSOR_INTEGRATIONS.md). Requires Docker for the GitHub MCP image.

## Per-stack suggestions

| Stack | Recommended | Notes |
|-------|-------------|-------|
| web | Cursor browser / DevTools MCP; docs-lookup (Context7) | Context7 is **user-added** until FOSS-reviewed — do not allowlist blindly |
| android | github + depsonar | Prefer local emulator skill over cloud-only tools |
| node | github + depsonar | Same baseline |
| python | github + depsonar | Same baseline |
| Next.js apps | Same as web + framework docs MCP | **Not** a Golden Path in this template — recipe only |

## Reference servers (filesystem / git / fetch) — audit

**Template audit (2026-11-19):** FOSS examples ([`mcp.foss.example`](../.cursor/mcp.foss.example), [`mcp.web.example`](../.cursor/mcp.web.example)) and the FOSS allowlist **do not** ship `@modelcontextprotocol/server-filesystem`, `mcp-server-git`, `mcp-server-fetch`, or `server-everything`. Children that add them must pin patched releases — do not use date-versioned npm installs without an explicit `@2.x` pin (semver ranks below `2025.*` / `2026.*`).

| Package | Registry | Minimum pin | Advisories |
|---------|----------|-------------|------------|
| `@modelcontextprotocol/server-filesystem` | npm | `2.5.0` | [v2.7.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0) (5 advisories, including `--read-only-dir` bypasses) + [GHSA-rppc-7pwm-qf4p](https://github.com/advisories/GHSA-rppc-7pwm-qf4p) (quadratic CPU stall) + [v2.4.1](https://github.com/modelcontextprotocol/servers/releases/tag/v2.6.0) + [v2.4.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.4.0) + [v2.5.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.5.0) |
| `mcp-server-git` | PyPI | `2026.12.18` | [v2.7.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0) (20 advisories, 5 critical; `ext::` remote credential redaction in `2026.12.18`) + [v2.6.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.6.0) |
| `mcp-server-fetch` | PyPI | `2026.12.11` | [v2.7.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0) (4 advisories: two memory blowups, a 16-minute hang, and robots.txt ignored when it starts with a UTF-8 BOM) + [v2.4.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.4.0) (SSRF/robots) + later fetch pins |
| `@modelcontextprotocol/server-everything` | npm | `2.4.1` | [v2.7.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0) (1 advisory: gzip memory DoS) + [v2.5.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.5.0) (NAT64) |

Opt-in snippets (not on the FOSS allowlist — add only after review):

```json
{
  "filesystem": {
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-filesystem@2.5.0", "/absolute/allowed/dir"]
  },
  "git": {
    "command": "uvx",
    "args": ["mcp-server-git==2026.12.18"]
  },
  "fetch": {
    "command": "uvx",
    "args": ["mcp-server-fetch==2026.12.11"]
  }
}
```

## Claude Code

Add a pinned server with `claude mcp add-json` (same pin policy as above), for example:

```bash
claude mcp add-json filesystem '{"command":"npx","args":["-y","@modelcontextprotocol/server-filesystem@2.4.3","/absolute/allowed/dir"]}'
```

Project `.mcp.json` edits need Claude Code 2.1.327 or later. Earlier versions ignore the project file.

## Local HTTP MCP servers

Stdio first. Use HTTP only when a server must run as a separate process, and then:

- bind to loopback only (`127.0.0.1`), never `0.0.0.0`;
- check the `Host` and `Origin` headers on every request and refuse other values (DNS-rebinding guard);
- require a random bearer token, kept out of committed files.

Reference: [GHSA-mx6p-3fg7-v6pj](https://github.com/advisories/GHSA-mx6p-3fg7-v6pj).

## Additional verified recipes (INSP-32)

### Official GitHub MCP Server (pinned Docker image)

```json
{
  "github": {
    "command": "docker",
    "args": ["run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "ghcr.io/github/github-mcp-server:v0.14.0"]
  }
}
```

### FastMCP local Python tool server (`jlowin/fastmcp`)

Bind strictly to `127.0.0.1` when using Streamable HTTP, or prefer stdio with pinned `uv` environments (`uv run --frozen`). Validate tool annotations (`readOnlyHint`, `destructiveHint`) before allowlisting.

### CodeGraph local code-intelligence MCP (`colbymchenry/codegraph`, MIT)

Iris ships a built-in zero-dependency graph in `packages/host/src/codegraph.ts`. For Rust-accelerated AST indexing across Claude Code, Cursor, Codex, OpenCode, Gemini, Antigravity, Kiro, Copilot, and Qwen Code, install a pinned release of `@colbymchenry/codegraph` locally and run it over stdio (never unpinned `npx -y`).

## Examples

- [`.cursor/mcp.web.example`](../.cursor/mcp.web.example) — FOSS baseline only (no filesystem/git/fetch)
- Commercial SaaS MCPs: [`CURSOR_COMMERCIAL_ACTIVATION.md`](CURSOR_COMMERCIAL_ACTIVATION.md)

## MCP Inspector

This template does **not** document or pin `@modelcontextprotocol/inspector`. If a descendant installs it, use **≥2.18.0** or **≥1.0.8** (terminal control characters, [GHSA-2mr9-588x-f57x](https://github.com/modelcontextprotocol/inspector/releases/tag/2.18.0); 1.0.8 also fixes [GHSA-v2hc-926m-x3hr](https://github.com/modelcontextprotocol/inspector/releases/tag/1.0.8); the earlier SSE size caps — [GHSA-3xgv-mvj6-g78r](https://github.com/modelcontextprotocol/inspector/releases/tag/2.16.0)).

## Chrome DevTools

Prefer Cursor’s built-in browser / IDE browser MCP for page inspection. Do not require a third-party DevTools server on the FOSS path.
