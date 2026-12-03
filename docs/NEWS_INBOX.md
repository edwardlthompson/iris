# News Inbox

Auto-collected inbox of news, upstream updates, security fixes, and ideas relevant to this repo, appended daily by News Bot.
A Cursor planning agent should review these items and fold the useful ones into BUILD_PLAN; entries are append-only, newest at the bottom.


## 2026-11-13

**News and updates**

- Wave of npm malware posing as MCP/agent tools (e.g. karma365-mcp, @rclaude/darwin-arm64, helper-agent); advisories say treat machines as compromised. [source](https://github.com/advisories/GHSA-72xc-q3v8-7grp)
- GitHub will pause Dependabot alerts on repos with no activity in the past year starting Dec 8, 2026; a push re-enables them. [source](https://github.blog/changelog/2026-11-10-dependabot-alerts-will-pause-on-inactive-repositories)
- MCP reference servers v2.4.0 fix 6 vulnerabilities (filesystem symlink escapes, git config command execution, fetch). [source](https://github.com/modelcontextprotocol/servers/releases/tag/v2.4.0)
- Modern Web Guidance 1.0 from Chrome, Edge, Firefox and MDN: an official coding-agent skill plus `legacy-scan` that flags legacy JS/CSS. [source](https://github.com/GoogleChrome/modern-web-guidance/releases/tag/v1.0.0)
- GitHub Blog guide to portable agent skills (SKILL.md that runs across agents). [source](https://github.blog/ai-and-ml/github-copilot/build-once-run-on-any-agent-a-practical-guide-to-agent-skills/)
- 'Enforcement over alignment': enforce must-happen agent rules with hooks, schemas, and state gates instead of more prompting. [source](https://blog.imjackofitall.com/posts/2026-11-12/)
- Issue types and issue fields (Priority, Effort, dates) are now available on personal-account repos. [source](https://github.blog/changelog/2026-11-11-issue-types-and-fields-are-available-for-personal-accounts)
- uv 0.13.8 (credential files now 0600, Python 3.16.0a2) and Ruff 0.17.5 (autofix bug fixes) released. [source](https://github.com/astral-sh/uv/releases/tag/0.13.8)


## 2026-11-14

**News and updates**

- wfx-loot campaign pushed a CI secret stealer into 17,000+ public repos using stolen GitHub credentials since Nov 10; an npm postinstall hook slipped past GitHub's workflow hold. IOCs: wfx-docs branch, .ci-xxxxxx.sh files, build-audit-*.yml workflows. [source](https://blog.gitguardian.com/wfx-loot-a-ci-secret-stealer-pushed-with-stolen-github-credentials/)
- Node.js November security releases (26.13.1 / 24.22.3 / 22.23.5) fix an unauthenticated HTTP/2 crash and an HTTPS heap leak that can expose TLS keys. [source](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases)
- Stack Overflow blog: 'Your coding agent shouldn't grade its own homework' — only 9.6% of 1,000 AI-written tests were useful; argues for an independent fresh-context QA agent. [source](https://stackoverflow.blog/2026/11/13/your-coding-agent-shouldn-t-grade-its-own-homework/)


## 2026-11-15

**News and updates**

- Cursor traced its Oct 29 incident to a vendor-exposed key: attackers copied some non-Privacy-Mode agent traces (some with pasted credentials) and briefly planted a backdoored Claude Code extension (2.1.312/2.1.313); contained since Nov 1. [source](https://cursor.com/blog/security-incident-update) · [IOCs](https://cursor.com/blog/claude-code-extension-security-notice)
- More agent-CLI lures flagged as npm malware: @claudecode/cli and zread CLI (all platform packages); treat any machine that installed them as compromised. [source](https://github.com/advisories/GHSA-vp2q-gp5r-xh5j) · [zread](https://github.com/advisories/GHSA-3429-mj25-c5wf)


## 2026-11-16

**News and updates**

- GitHub Actions will block `pull_request_target` runs in public repos by default from Dec 2 unless an Actions event policy allows them; today (Nov 16) 12:00–14:00 AST is the second brownout. [source](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)
- Git 2.56.1 (Nov 10) fixes 6 vulnerabilities, including code execution on recursive clone (CVE-2026-111760); backports 2.55.1–2.50.2 and Git for Windows 2.56.1 shipped the same day; GitHub is patching hosted runners. [source](https://github.blog/open-source/git/git-security-vulnerabilities-announced-7/)
- Google Antigravity 2.32.0 adds Dynamic Workflows: a reviewable, saved Python script fans work out to sub-agents that return JSON-Schema-checked results (SDK 0.1.22 `beta.workflows`). [source](https://antigravity.google/docs/dynamic-workflows/) · [changelog](https://antigravity.google/docs/changelog)


## 2026-11-18

Catch-up for Nov 17–18 (the daily brief did not run those mornings).

**News and updates**

- Both `pull_request_target` brownouts (Nov 9 and Nov 16) have passed, and MultiAppShare-'s `.github/workflows/pr-title.yml` still uses `pull_request_target`. The default block becomes permanent on Dec 2. [source](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)
- Unauthorized PyPI releases 1.26.1 and 1.26.2 of Microsoft's `agent-framework` (Nov 17, now removed) dropped a `.pth` hook that stole env secrets, credential files, and Azure/GitHub OIDC tokens on every Python start. Pin to 1.26.0 or don't install it; treat any hit as compromised. [source](https://www.wiz.io/blog/malicious-version-of-microsofts-agent-framework-published-to-pypi) · [uv 0.13.9](https://github.com/astral-sh/uv/releases/tag/0.13.9) rejects wheels advertised under a different package name.
- MCP reference servers v2.5.0 fix eight vulnerabilities in `mcp-server-git`, `@modelcontextprotocol/server-filesystem` and `server-everything` (git maintenance/hooks, symlink directory swaps, NAT64 SSRF). Upgrade git to 2026.11.18 and filesystem to 2.4.0 (pin date-versioned installs explicitly). [source](https://github.com/modelcontextprotocol/servers/releases/tag/v2.5.0)
- MCP Inspector 2.16.0 and 1.0.6 cap SSE line and event size to stop an unbounded-buffer denial of service (GHSA-3xgv-mvj6-g78r). [source](https://github.com/modelcontextprotocol/inspector/releases/tag/2.16.0) · [v1](https://github.com/modelcontextprotocol/inspector/releases/tag/1.0.6)


## 2026-11-19

**News and updates**

- Update on the agent-framework PyPI compromise: Wiz ties the malicious uploads to a stolen Microsoft ESRP release-signing certificate, and a same-day PyPI account was listed on 14 Microsoft projects (including Semantic Kernel and AutoGen). The bad wheels were live 39 minutes (427 downloads); 1.26.2 also requested GitHub Actions/Azure OIDC tokens, so treat them as exposed for workflows with `id-token: write`. No repo here depends on semantic-kernel or autogen; the existing P2s still apply. [source](https://sxz.io/microsoft-agent-framework-pypi-credential-stealer-esrp-certificate-14-projects/)
- Claude Code 2.1.327/2.1.328: `claude mcp add-json -` reads server JSON from stdin, a bug that deleted other top-level keys from project `.mcp.json` is fixed, and mcp_tool hooks gain `"onFailure": "block"`. [2.1.327](https://github.com/anthropics/claude-code/releases/tag/v2.1.327) · [2.1.328](https://github.com/anthropics/claude-code/releases/tag/v2.1.328)
- "The App Works. Here Is What the Agent Never Checked.": five holes agent-built apps keep shipping (missing record ownership checks, keys in git, user-controlled admin flags, browser-trusted payments, agents on the live DB). [source](https://lambdalynx.dev/vibe-coding-security/)


## 2026-11-20

**News and updates**

- Gradle 9.9.2 and 8.14.8 (Nov 19) fix four High-severity build-tool bugs: SFTP repositories didn't verify host keys, transitive snapshot dependencies skipped dependency verification, TestKit used a predictable temp directory, and the daemon registry was briefly readable by other local users. 9.9.2 also fixes a 9.9.0 plugin-resolution regression with registries that answer 401. Wrappers older than 9.9.1/8.14.7 also miss the earlier Critical fix (version-catalog values run as code). [9.9.2 notes](https://docs.gradle.org/9.9.2/release-notes.html) · [8.14.8 notes](https://docs.gradle.org/8.14.8/release-notes.html)
- ETSI published EN 301 549 4th edition (Nov 17), the European Accessibility Act's harmonised ICT accessibility standard: web, document and software requirements move to current guidance (reported as WCAG 2.2), cognitive-accessibility requirements get stronger, and conformance/testing methodology is added. ETSI also published EN 303 919 for accessible emergency communications. [ETSI](https://www.etsi.org/newsroom/press-releases/etsi-advances-digital-accessibility-across-europe-with-two-standards/) · [WCAG 2.2 detail](https://ifdb.io/en/en-301-549-v4-1-1-wcag-2-2-becomes-the-benchmark-what-businesses-need-to-know-now/)
- A wave of DNS-rebinding advisories hit local HTTP MCP servers (obsidian-sync-mcp, @doist/todoist-mcp, jupyter-mcp-server, k8s-mcp-server): each bound to loopback but didn't validate the Host/Origin header (or skipped auth on HTTP), so any web page the user visited could rebind a hostname to 127.0.0.1 and call every MCP tool. [obsidian-sync-mcp](https://github.com/advisories/GHSA-mx6p-3fg7-v6pj) · [todoist-mcp](https://github.com/advisories/GHSA-833v-v58w-294h) · [jupyter-mcp-server](https://github.com/advisories/GHSA-9x8x-crjq-g64h) · [k8s-mcp-server](https://github.com/advisories/GHSA-m932-63jc-4jqq)
- Socket's "Hardening GitHub Actions Against Insider Threats" (part 2) covers stolen maintainer tokens rather than malicious PRs: phishing-resistant 2FA, no long-lived tokens, rulesets restricting who can change .github/workflows/**, Actions execution protections, OIDC trusted publishing, a "Restrict deletions on all branches" ruleset that blocks the cover-tracks step, and alerts on config events (deploy key added, ruleset relaxed, repo flipped public). GitGuardian's React2STEAL write-up shows hijacked accounts quietly gaining scan.yml workflows. [Socket](https://socket.dev/blog/hardening-github-actions-against-insider-threats) · [GitGuardian](https://blog.gitguardian.com/react2steal-hijacked-github-accounts-exploit-react2shell-and-publish-stolen-secrets/)


## 2026-11-25

**News and updates**

- uv 0.13.10 (Nov 24) fixes [GHSA-vjvj-3m3f-fgmm](https://github.com/astral-sh/uv/security/advisories/GHSA-vjvj-3m3f-fgmm) (Low): a crafted ZIP wheel or sdist can install different file contents under uv than under pip, because the two disagree on ZIP data-descriptor sizes. Exploitation needs someone to install an attacker-controlled distribution; PyPI now rejects many of these malformed ZIPs, but local and third-party indexes may not. The open template pin still cites 0.13.8. [0.13.10](https://github.com/astral-sh/uv/releases/tag/0.13.10)

- GitGuardian planted AWS keys in Docker Hub images and saw bots use them in 7.86 seconds; they also argue that provider Zero Data Retention is not a control, because bait prompts leaked keys from three AI providers and those keys were tested within hours. The practical fixes are .dockerignore (so `.gitignore` secrets do not land in image layers), agent-config hygiene, and redaction before a prompt leaves the laptop. [Docker Hub write-up](https://blog.gitguardian.com/docker-hub-secrets-ai-agentsuntitled/) · [ZDR write-up](https://blog.gitguardian.com/zero-data-retention-ai-prompts/)

- Vercel and shadcn released UI SDK, a library of UI behaviors (popup, selection, typeahead, and similar) that agents can compose into components and then operate without clicking through a screenshot. Better Stack's write-up notes that UI SDK can mark a control as needing a person, and in their test UI-SDK agents asked first, but ordinary browser-tool agents clicked through because they never see the mark. [UI SDK](https://ui-sdk.dev) · [GitHub](https://github.com/vercel-labs/ui) · [Better Stack](https://www.youtube.com/watch?v=ubK6Q53jKg8)


## 2026-11-26

**News and updates**

- Vite 8.4.0 shipped Nov 26, and Vite's support policy now covers only 8.x, 7.3 and 6.4. iris resolves vite 5.4.21 through vitest ^2.1.8 in every workspace (pnpm-lock: vite@5.4.21, vitest@2.1.9). Vite 5 is out of support, falls inside the "<= 6.4.3" ranges of the October dev-server advisories (e.g. GHSA-rq7h-c2jc-7f22 fs.allow bypass), and has no patched 5.x. The APB examples (vitest ^5) are already fine. [Vite releases / support](https://vite.dev/releases) · [v8.4.0](https://github.com/vitejs/vite/releases/tag/v8.4.0)

- apps/phone/android's Gradle wrapper is 8.14.3 (verified in gradle-wrapper.properties today), below 8.14.8, which fixes four High-severity issues (SFTP host keys, snapshot dependency verification, TestKit temp dir, daemon registry) from the Nov 20 brief. iris was created after that brief, so it never got the task. examples/android is already on 9.9.2. [8.14.8 release notes](https://docs.gradle.org/8.14.8/release-notes.html)

- Capacitor fixed a high-severity advisory on Nov 25 ([GHSA-jjx3-p5hf-mvvc](https://github.com/ionic-team/capacitor/security/advisories/GHSA-jjx3-p5hf-mvvc), internal proxy routes and path traversal) plus an Android crash bug ([GHSA-2wpp-cw6c-mj9q](https://github.com/ionic-team/capacitor/security/advisories/GHSA-2wpp-cw6c-mj9q)). These are repository-only advisories that Dependabot will not flag. News only for iris: apps/phone already resolves @capacitor/* 8.6.3, the patched release. [8.6.3](https://github.com/ionic-team/capacitor/releases/tag/8.6.3)

- Google Antigravity 2.35.0–2.35.2 (Nov 23–25) adds a built-in Conversation Management API (create/list/inspect/rename/pin/archive/tag/delete local conversations), unlimited local history, auto-resume after restart, and mid-turn model switching. iris's adapter-antigravity drives Antigravity over CDP (:9000); a supported conversation API may be a sturdier path for history and thread listing. [Antigravity changelog](https://antigravity.google/docs/changelog)

- Conductor moved its agent-workspace desktop app from Tauri to Electron (0.95.0, Nov 16; numbers posted Nov 24), keeping its Rust local server: workspaces open 71% faster, startup-to-render is 4.6x faster and RAM is 35% lower, while the download grew from about 200 MB to about 500 MB. A real-world counterpoint to "Tauri is always lighter": measure cold start and RAM on the real WebView (WebKitGTK on Linux, WebView2 on Windows) rather than assume. [Conductor 0.95.0](https://www.conductor.build/changelog/0.95.0-agents-that-manage-your-local-workspaces) · [X post](https://x.com/charlieholtz/status/2125351294965805147)


## 2026-11-27

**News and updates**

- pnpm [12.24.0](https://github.com/pnpm/pnpm/releases/tag/v12.24.0) (Nov 26, on `next-12`) now parses package tarballs the way npm does or refuses them, closing a gap where ambiguous tar headers could install different files under pnpm than npm. iris pins `packageManager: pnpm@9.15.9` (also in ci.yml), and the 9.x line is outside every patched range of pnpm's high-severity install advisories: tarball `name` escape → arbitrary file write ([GHSA-vq4v-j7r6-jq4m](https://github.com/pnpm/pnpm/security/advisories/GHSA-vq4v-j7r6-jq4m)), lockfile depPath virtual-store traversal ([GHSA-c59q-g84q-2gj5](https://github.com/pnpm/pnpm/security/advisories/GHSA-c59q-g84q-2gj5)), and manifest identity spoof running attacker lifecycle scripts ([GHSA-5wx6-mg75-v57r](https://github.com/pnpm/pnpm/security/advisories/GHSA-5wx6-mg75-v57r)), fixed only in 10.34.x and 11.x. pnpm 9 also runs dependency lifecycle scripts by default and CI installs without `--ignore-scripts`; a maintained pnpm turns on default build-script blocking, which matters for a host that holds agent and pool credentials.

- Catch-up (published Nov 23–24, missed earlier): LiteLLM posted about ten proxy [security advisories](https://github.com/BerriAI/litellm/security/advisories), all fixed by [1.111.0](https://pypi.org/project/litellm/1.111.0/). Two are high: client-side `api_base` deployment poisoning (GHSA-m8fp-3f3g-j5p7, fixed 1.103.0) and a JWT/SSO email-fallback sign-in as another user (GHSA-w5h5-479w-p5hx, fixed 1.111.0); others cover router fallbacks reaching disallowed models, unhashed virtual keys and Authorization/Cookie headers in spend logs, and an unauthenticated /public/mcp_hub. iris runs LiteLLM on 127.0.0.1 only, but packages/pool, packaging/*/build-*.mjs and iris.service pin no LiteLLM version, so the optional MSI/deb component could install an affected release.

- MCP reference servers [v2.6.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.6.0) (Nov 27) fixes six more `mcp-server-git` holes (Git LFS running programs from a repo's `.git/config` GHSA-6663-fm5v-gqm5, `git_remote` credential leak GHSA-wvv2-676g-r57j, `repo_path` env-var expansion GHSA-f33v-89w7-f9vc, `git_merge` overwriting an ignored `.env`), a `server-memory` symlink bug (GHSA-48j5-hj63-c82c), the rest of the `mcp-server-fetch` robots.txt fix, and a Windows junction race in `server-filesystem`. Fixed versions: git and fetch 2026.11.27, memory 2.2.2, filesystem 2.4.1; date-versioned installs won't upgrade on their own. MCP Inspector [2.17.0](https://github.com/modelcontextprotocol/inspector/releases/tag/2.17.0) / [1.0.7](https://github.com/modelcontextprotocol/inspector/releases/tag/1.0.7) block NAT64 / IPv4-in-IPv6 addresses that reached cloud metadata (GHSA-v2gx-m79c-pvxj). iris's vendored `.cursor/mcp-allowlist.json` / docs/MCP_RECIPES.md copy still says 2026.11.18 / 2.4.0; pull the bump from APB once it lands.

- Antigravity CLI [1.5.18](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.18) (Nov 26) makes permission rules and approval prompts apply to files reached via `file:///` URIs, and [1.5.17](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.17) fixed Gemini Enterprise / model-gateway sessions bypassing deny rules on `.git`, `.env`, `hooks.json` and `mcp_config.json`. News only: iris drives the Antigravity IDE over CDP, not `agy` (`agy acp` is only a noted alternative), so this is tool hygiene: update `agy` wherever it's installed. (Antigravity-Remote, where this would have landed, is now archived.)


## 2026-11-28

**News and updates**

- Dragos [canary study](https://www.dragos.com/blog/ai-supply-chain-security-canary-tokens): about 2 million prompts carrying unique canary AWS keys and URLs (July–November) showed at least three hosting providers whose prompt traffic was being stolen, marketplace resellers reading prompts through ordinary logging, and providers ignoring Zero Data Retention (ZDR) settings. OpenRouter says it was not breached, but it [offboarded three providers and removed 125 endpoints from ZDR eligibility](https://openrouter.ai/blog/announcements/data-processing-incidents-on-inference-providers/). iris's generated LiteLLM config (packages/pool/src/litellm.ts) sends no OpenRouter provider preferences, so OpenRouter's default data_collection "allow" applies with no ZDR restriction, and cost-aware routing favours exactly the cheap reseller legs Dragos flags. [Better Stack short](https://www.youtube.com/shorts/xA9NL6TvgeU) · [Ars Technica](https://arstechnica.com/security/2026/11/a-leaky-ai-supply-chain-is-exposing-secret-user-data-at-an-alarming-rate/) · [OpenRouter provider selection docs](https://openrouter.ai/docs/guides/routing/provider-selection)


## 2026-11-30

**News and updates**

- Google's Antigravity terms bar the pattern Iris shipped today. A Google maintainer [answered on antigravity-cli#1493](https://github.com/google-antigravity/antigravity-cli/issues/1493) that on consumer sign-in (Free, AI Plus/Pro/Ultra) a third-party app, agent harness or background task may not drive `agy acp` or `agy -p`, with no exception for personal single-account use; the [Antigravity FAQ](https://antigravity.google/docs/faq) warns this "can result in suspension or termination of your account". Paseo [removed its background `agy -p /usage` meter](https://github.com/getpaseo/paseo/pull/10953) on Nov 27 for exactly this reason, and this weekend's [X story on Google's Antigravity integration rules](https://x.com/i/trending/2127250273500328216) (Nov 30) repeats that third-party agents should use an API key. Iris main (cef48fb, b54343b, 6f5a946 on Nov 30) now runs Antigravity as an ACP CLI leg picked by the router and polls `agy -p "/usage"` automatically for the usage dial, and docs/help/CLI_SETUP.md recommends signing `agy` in with a personal Google account. The sanctioned route is `GEMINI_API_KEY` (gemini-api-key) or Google Cloud credentials.

- pnpm [12.25.0](https://github.com/pnpm/pnpm/releases/tag/v12.25.0) / [12.25.1](https://github.com/pnpm/pnpm/releases/tag/v12.25.1) (Nov 29) carry security fixes: tarball/git/directory deps with an invalid `name` (one that could pass for a registry package in the lockfile and `allowBuilds`) are refused, two URL deps can no longer share a virtual-store directory, and Unix store lock files open relative to a verified directory handle. Separately, [GHSA-vhr2-359g-qgjm](https://github.com/pnpm/pnpm/security/advisories/GHSA-vhr2-359g-qgjm) (High, Nov 28) lets a crafted `pnpm-lock.yaml` run lifecycle scripts in CI on pnpm 11.5.3–11.28.4 (fixed 11.28.5). Iris is still on pnpm 9.15.9, and its open lane row already plans the move.


## 2026-12-01

**News and updates**

- Cursor is now Grok Build ([announcement](https://grok.com/news/cursor-is-now-grok-build), [Cursor forum](https://forum.cursor.com/t/cursor-is-now-grok-build/179623), Nov 30). The Cursor desktop app becomes the Grok Build desktop app, and its Agents Window was rewritten from scratch: it is no longer built on the IDE's VS Code internals and runs heavy work in worker threads (open beta now, wider rollout over the coming weeks). The Cursor CLI's agent harness moves into the Grok Build TUI; command-line and API automations that call `agent` keep working, and `@Cursor` tags in Slack/GitHub/Linear/Jira become `@Build` from Dec 7. Iris's Cursor adapter drives the Agents Window and workbench pages over CDP (packages/adapter-cursor/src/cdp.ts, bridge-cdp.ts, busy-cdp.ts, model-picker-cdp.ts), looks for `Cursor.exe` under `Programs\cursor` (workspace-cdp.ts), and refreshes Cursor's session token via api2.cursor.sh for the usage meter (packages/usage/src/session-db.ts), so the rewrite and rename can break page detection, selectors or paths without warning.

- Google rewrote Antigravity Additional Terms §6 on Nov 30 ([terms](https://antigravity.google/terms/), [9to5Google](https://9to5google.com/2026/11/30/google-antigravity-terms-account-bans/)). Running the unmodified Antigravity harness through its supported interfaces is now explicitly permitted: wrapping it in a third-party UI via Agent Client Protocol, calling it as a tool or subagent from another harness, and using the CLI in headless mode. Still banned: using Antigravity OAuth tokens or entitlements directly in other software, repurposing the harness as a raw model proxy for another agent loop or inference backend, and sharing or pooling one entitlement across users. Violations now suspend only Antigravity access, with an appeal path and no effect on the wider Google account. This supersedes the Nov 30 P1 lane row (based on antigravity-cli#1493) that planned to switch the ACP leg off on consumer sign-in and remove the `agy -p "/usage"` poll; that row has been retargeted below instead of being worked as written.

- cross-spawn 7.1.0 / 6.0.7 fix a critical Windows command injection ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), CVE-2026-137199, published to the advisory DB Dec 1). When a batch file such as `npm.cmd` or a global shim forwards its arguments, `cmd.exe` parses them a second time, and a crafted argument can break out of its quotes and run commands; the advisory notes that `options.shell` never escapes anything by design. Iris's lockfile has cross-spawn 7.0.6 (Capacitor CLI and eslint tooling). More directly, packages/adapter-claude/src/cli-runtime.ts spawns `claude.cmd` with `shell: true` on Windows and passes the phone prompt as an argument, so a prompt containing `&`, `|` or quotes is split or run by `cmd.exe` before Claude ever sees it.

- Capacitor 9.0.0 is GA ([Ionic blog](https://ionic.io/blog/capacitor-9-now-generally-available), [release](https://github.com/ionic-team/capacitor/releases/tag/9.0.0), Nov 30). On Android it requires AGP 9.4.1, Gradle 9.8.2, compileSdk/targetSdk 37 (Android 17) and minSdk 26, turns on R8 for release builds by default, and makes edge-to-edge and the System Bars plugin's native inset handling the default; the Cordova layer is now only bundled when a Cordova plugin is present ([update guide](https://capacitorjs.com/docs/updating/9-0)). apps/phone is on @capacitor/* 8.6.3 with compileSdk 36 and Gradle 8.14.3, so this is a planned migration rather than an urgent one.


## 2026-12-02

**News and updates**

- Antigravity CLI [1.5.22](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.22) (Dec 2) adds an `agy usage` subcommand that reports account quota without starting a conversation, with the same output as `agy -p "/usage"` in text, `--output-format json|stream-json` and `--json`. Iris polls quota with `agy -p /usage --output-format json` (packages/usage/src/antigravity.ts) and already has to reject results where that call started a model turn (`num_turns > 0`), so the dedicated subcommand removes that failure mode. The same release previews one diff per edit hunk in `agy acp` permission prompts (the ACP leg will show more, smaller prompts), guides the agent toward PowerShell 5.1 syntax on Windows machines without pwsh, and fixes `agy mcp add` handling of `--` arguments.

- node-tar got 18 advisories on Dec 2 ([repo advisories](https://github.com/isaacs/node-tar/security/advisories), e.g. [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4)): symlink and hard-link containment bypasses that let a crafted archive write outside the extraction folder, PAX header parsing differentials, and several denial-of-service bugs. Almost all are fixed only in tar 8.0.0 (8.0.2 for the path-reservation DoS), which is a new major: ESM-only and Node >= 22. Iris's lockfile has tar 7.5.23, pulled in only by @capacitor/cli (build tooling, not the desktop host or phone app), so exposure is limited to archives the Capacitor CLI unpacks.

- pnpm [12.26.0](https://github.com/pnpm/pnpm/releases/tag/v12.26.0) (Dec 2) carries security fixes: lifecycle scripts now run with an absolute `/bin/sh` so a dependency's `sh` bin can't replace the shell, tarballs end where npm would stop reading them, and `pnpm view` strips control characters from registry metadata. A new pnpm advisory ([GHSA-xwqh-w7q3-hm98](https://github.com/pnpm/pnpm/security/advisories/GHSA-xwqh-w7q3-hm98), git-dependency symlinks importing files outside the clone) only affects 11.0.9–11.28.4. The open lane row to leave pnpm 9.15.9 already allows 12.25.1+; 12.26.0 is the better target now.

_Open planning tasks from this day were moved to BUILD_PLAN on 2026-12-03 (tar >=8.0.2 override)._
