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

**Tasks for the planning agent**

- [x] Pin and allowlist MCP server packages in templates — Agent/MCP package names are an active npm malware lure, so unpinned `npx -y` in descendant configs is a real risk. Label: `[AGENT][LOCAL]` · Priority: P1 · https://github.com/advisories/GHSA-72xc-q3v8-7grp (synced to BUILD_PLAN)
- [x] Document Dependabot inactive-repo pause in the template — Descendants that go quiet lose Dependabot alerts from Dec 8 unless they get a push. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.blog/changelog/2026-11-10-dependabot-alerts-will-pause-on-inactive-repositories (synced to BUILD_PLAN)
- [x] Audit template MCP examples for filesystem/git/fetch servers — If any descendant uses those reference servers, it must move to the patched v2.4.0 releases. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/modelcontextprotocol/servers/releases/tag/v2.4.0 (synced to BUILD_PLAN)
- [x] Offer Modern Web Guidance as a skill for web descendants — Gives web children an official, versioned agent skill and a legacy-pattern scan. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/GoogleChrome/modern-web-guidance/releases/tag/v1.0.0 (synced to BUILD_PLAN)
- [x] Package sprint and update-check procedures as portable skills — Lets every descendant reuse the same procedures across agents. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.blog/ai-and-ml/github-copilot/build-once-run-on-any-agent-a-practical-guide-to-agent-skills/ (synced to BUILD_PLAN)
- [x] Turn key template rules into hook or CI gates — Enforced gates are more reliable than prose rules the agent may skip. Label: `[AGENT][LOCAL]` · Priority: P3 · https://blog.imjackofitall.com/posts/2026-11-12/ (synced to BUILD_PLAN)
- [x] Evaluate mapping BUILD_PLAN owners to issue types/fields — Native issue types/fields now work on personal repos and could mirror the label scheme. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.blog/changelog/2026-11-11-issue-types-and-fields-are-available-for-personal-accounts (synced to BUILD_PLAN)
- [x] Bump uv and Ruff pins in template tooling — Picks up the credential-file permission fix and safer autofixes. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/astral-sh/uv/releases/tag/0.13.8 (synced to BUILD_PLAN, in the 2026-11-25 uv row)

## 2026-11-14

**News and updates**

- wfx-loot campaign pushed a CI secret stealer into 17,000+ public repos using stolen GitHub credentials since Nov 10; an npm postinstall hook slipped past GitHub's workflow hold. IOCs: wfx-docs branch, .ci-xxxxxx.sh files, build-audit-*.yml workflows. [source](https://blog.gitguardian.com/wfx-loot-a-ci-secret-stealer-pushed-with-stolen-github-credentials/)
- Node.js November security releases (26.13.1 / 24.22.3 / 22.23.5) fix an unauthenticated HTTP/2 crash and an HTTPS heap leak that can expose TLS keys. [source](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases)
- Stack Overflow blog: 'Your coding agent shouldn't grade its own homework' — only 9.6% of 1,000 AI-written tests were useful; argues for an independent fresh-context QA agent. [source](https://stackoverflow.blog/2026/11/13/your-coding-agent-shouldn-t-grade-its-own-homework/)

**Tasks for the planning agent**

- [x] Audit the repo for wfx-loot IOCs — Checks for the wfx-docs branch/PR, .ci-*.sh files, build-audit-*.yml workflows and new npm lifecycle hooks, since the campaign steals CI secrets and Cursor credentials. Label: `[AGENT][LOCAL]` · Priority: P1 · https://blog.gitguardian.com/wfx-loot-a-ci-secret-stealer-pushed-with-stolen-github-credentials/ (synced to BUILD_PLAN)
- [x] Default template CI installs to --ignore-scripts — Blocks postinstall-hook payloads like wfx-loot in every descendant repo. Label: `[AGENT][LOCAL]` · Priority: P2 · https://blog.gitguardian.com/wfx-loot-a-ci-secret-stealer-pushed-with-stolen-github-credentials/ (synced to BUILD_PLAN)
- [x] Bump pinned Node to 24.22.3 or 26.13.1 — Picks up fixes for a high-severity HTTP/2 crash and HTTPS heap leak. Label: `[AGENT][LOCAL]` · Priority: P2 · https://nodejs.org/en/blog/vulnerability/november-2026-security-releases (synced to BUILD_PLAN)
- [x] Add an independent-verifier step to /verify — A fresh-context reviewer that cannot edit tests catches what the coding agent's own tests miss. Label: `[AGENT][LOCAL]` · Priority: P3 · https://stackoverflow.blog/2026/11/13/your-coding-agent-shouldn-t-grade-its-own-homework/ (synced to BUILD_PLAN)

## 2026-11-15

**News and updates**

- Cursor traced its Oct 29 incident to a vendor-exposed key: attackers copied some non-Privacy-Mode agent traces (some with pasted credentials) and briefly planted a backdoored Claude Code extension (2.1.312/2.1.313); contained since Nov 1. [source](https://cursor.com/blog/security-incident-update) · [IOCs](https://cursor.com/blog/claude-code-extension-security-notice)
- More agent-CLI lures flagged as npm malware: @claudecode/cli and zread CLI (all platform packages); treat any machine that installed them as compromised. [source](https://github.com/advisories/GHSA-vp2q-gp5r-xh5j) · [zread](https://github.com/advisories/GHSA-3429-mj25-c5wf)

**Tasks for the planning agent**

- [x] Add a "never paste secrets into agent chats or support" rule to the AGENTS.md contract — Agent traces can leak, as Cursor's incident showed, and every descendant inherits this contract. Label: `[AGENT][LOCAL]` · Priority: P2 · https://cursor.com/blog/security-incident-update (synced to BUILD_PLAN)
- [x] Add @claudecode/cli, zread_cli and @zread/cli-* to the MCP/agent package denylist — Keeps template scripts and descendant MCP configs from installing the newest agent-lure malware. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/advisories/GHSA-vp2q-gp5r-xh5j (synced to BUILD_PLAN)

## 2026-11-16

**News and updates**

- GitHub Actions will block `pull_request_target` runs in public repos by default from Dec 2 unless an Actions event policy allows them; today (Nov 16) 12:00–14:00 AST is the second brownout. [source](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)
- Git 2.56.1 (Nov 10) fixes 6 vulnerabilities, including code execution on recursive clone (CVE-2026-111760); backports 2.55.1–2.50.2 and Git for Windows 2.56.1 shipped the same day; GitHub is patching hosted runners. [source](https://github.blog/open-source/git/git-security-vulnerabilities-announced-7/)
- Google Antigravity 2.32.0 adds Dynamic Workflows: a reviewable, saved Python script fans work out to sub-agents that return JSON-Schema-checked results (SDK 0.1.22 `beta.workflows`). [source](https://antigravity.google/docs/dynamic-workflows/) · [changelog](https://antigravity.google/docs/changelog)

**Tasks for the planning agent**

- [x] Fail validate-workflow-actions on `on: pull_request_target` — The decision log already rejects it, and a check stops descendants from shipping workflows that break when GitHub blocks them on Dec 2. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/ (synced to BUILD_PLAN)
- [x] Update Git to 2.56.1+ on dev hosts and have the template update checker warn below the patched version — Every descendant is cloned and recursively updated on these hosts, so an old Git is a code-execution risk. Label: `[HUMAN]` · Priority: P2 · https://github.blog/open-source/git/git-security-vulnerabilities-announced-7/ (synced to BUILD_PLAN)
- [x] Prototype a saved fan-out script for /verify in the Antigravity adapter docs — One schema-bound reviewer per changed file gives a reviewable, re-runnable verify step for Antigravity users. Label: `[AGENT][LOCAL]` · Priority: P3 · https://antigravity.google/docs/dynamic-workflows/ (synced to BUILD_PLAN)

## 2026-11-18

Catch-up for Nov 17–18 (the daily brief did not run those mornings).

**News and updates**

- Both `pull_request_target` brownouts (Nov 9 and Nov 16) have passed, and MultiAppShare-'s `.github/workflows/pr-title.yml` still uses `pull_request_target`. The default block becomes permanent on Dec 2. [source](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)
- Unauthorized PyPI releases 1.26.1 and 1.26.2 of Microsoft's `agent-framework` (Nov 17, now removed) dropped a `.pth` hook that stole env secrets, credential files, and Azure/GitHub OIDC tokens on every Python start. Pin to 1.26.0 or don't install it; treat any hit as compromised. [source](https://www.wiz.io/blog/malicious-version-of-microsofts-agent-framework-published-to-pypi) · [uv 0.13.9](https://github.com/astral-sh/uv/releases/tag/0.13.9) rejects wheels advertised under a different package name.
- MCP reference servers v2.5.0 fix eight vulnerabilities in `mcp-server-git`, `@modelcontextprotocol/server-filesystem` and `server-everything` (git maintenance/hooks, symlink directory swaps, NAT64 SSRF). Upgrade git to 2026.11.18 and filesystem to 2.4.0 (pin date-versioned installs explicitly). [source](https://github.com/modelcontextprotocol/servers/releases/tag/v2.5.0)
- MCP Inspector 2.16.0 and 1.0.6 cap SSE line and event size to stop an unbounded-buffer denial of service (GHSA-3xgv-mvj6-g78r). [source](https://github.com/modelcontextprotocol/inspector/releases/tag/2.16.0) · [v1](https://github.com/modelcontextprotocol/inspector/releases/tag/1.0.6)

**Tasks for the planning agent**

- [x] Confirm agent-framework 1.26.1/1.26.2 is absent and add a denylist plus .pth hook check — The template should keep descendants off the compromised releases and teach them to reject unexpected Python startup hooks. Label: `[AGENT][LOCAL]` · Priority: P2 · https://www.wiz.io/blog/malicious-version-of-microsofts-agent-framework-published-to-pypi (synced to BUILD_PLAN)
- [x] Upgrade template MCP git/filesystem/everything servers to the v2.5.0 patches — v2.4.0 left eight more git/filesystem/SSRF bugs; date-versioned filesystem installs will not move to 2.4.0 on their own. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/modelcontextprotocol/servers/releases/tag/v2.5.0 (synced to BUILD_PLAN)
- [x] Upgrade MCP Inspector to 2.16.0 or 1.0.6 if the template documents it — A malicious MCP server could previously crash the Inspector proxy with an unbounded SSE stream. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/modelcontextprotocol/inspector/releases/tag/2.16.0 (synced to BUILD_PLAN)

## 2026-11-19

**News and updates**

- Update on the agent-framework PyPI compromise: Wiz ties the malicious uploads to a stolen Microsoft ESRP release-signing certificate, and a same-day PyPI account was listed on 14 Microsoft projects (including Semantic Kernel and AutoGen). The bad wheels were live 39 minutes (427 downloads); 1.26.2 also requested GitHub Actions/Azure OIDC tokens, so treat them as exposed for workflows with `id-token: write`. No repo here depends on semantic-kernel or autogen; the existing P2s still apply. [source](https://sxz.io/microsoft-agent-framework-pypi-credential-stealer-esrp-certificate-14-projects/)
- Claude Code 2.1.327/2.1.328: `claude mcp add-json -` reads server JSON from stdin, a bug that deleted other top-level keys from project `.mcp.json` is fixed, and mcp_tool hooks gain `"onFailure": "block"`. [2.1.327](https://github.com/anthropics/claude-code/releases/tag/v2.1.327) · [2.1.328](https://github.com/anthropics/claude-code/releases/tag/v2.1.328)
- "The App Works. Here Is What the Agent Never Checked.": five holes agent-built apps keep shipping (missing record ownership checks, keys in git, user-controlled admin flags, browser-trusted payments, agents on the live DB). [source](https://lambdalynx.dev/vibe-coding-security/)

**Tasks for the planning agent**

- [x] Add a Claude Code line to docs/MCP_RECIPES.md: use `claude mcp add-json -` with the same pinned server JSON and require Claude Code 2.1.327+ for project `.mcp.json` edits — older versions silently drop other tools' servers and `$schema` from a shared .mcp.json, and stdin keeps tokens off the command line. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/anthropics/claude-code/releases/tag/v2.1.327 (synced to BUILD_PLAN)
- [x] Add an "authz & payments" gate to the /verify checklist for the web/node Golden Path (two-account ownership test, server-side role check, server-verified payments, agent never on the prod DB) — gitleaks/semgrep catch keys but not the logic holes agents skip. Label: `[AGENT][LOCAL]` · Priority: P3 · https://lambdalynx.dev/vibe-coding-security/ (synced to BUILD_PLAN)

## 2026-11-20

**News and updates**

- Gradle 9.9.2 and 8.14.8 (Nov 19) fix four High-severity build-tool bugs: SFTP repositories didn't verify host keys, transitive snapshot dependencies skipped dependency verification, TestKit used a predictable temp directory, and the daemon registry was briefly readable by other local users. 9.9.2 also fixes a 9.9.0 plugin-resolution regression with registries that answer 401. Wrappers older than 9.9.1/8.14.7 also miss the earlier Critical fix (version-catalog values run as code). [9.9.2 notes](https://docs.gradle.org/9.9.2/release-notes.html) · [8.14.8 notes](https://docs.gradle.org/8.14.8/release-notes.html)
- ETSI published EN 301 549 4th edition (Nov 17), the European Accessibility Act's harmonised ICT accessibility standard: web, document and software requirements move to current guidance (reported as WCAG 2.2), cognitive-accessibility requirements get stronger, and conformance/testing methodology is added. ETSI also published EN 303 919 for accessible emergency communications. [ETSI](https://www.etsi.org/newsroom/press-releases/etsi-advances-digital-accessibility-across-europe-with-two-standards/) · [WCAG 2.2 detail](https://ifdb.io/en/en-301-549-v4-1-1-wcag-2-2-becomes-the-benchmark-what-businesses-need-to-know-now/)
- A wave of DNS-rebinding advisories hit local HTTP MCP servers (obsidian-sync-mcp, @doist/todoist-mcp, jupyter-mcp-server, k8s-mcp-server): each bound to loopback but didn't validate the Host/Origin header (or skipped auth on HTTP), so any web page the user visited could rebind a hostname to 127.0.0.1 and call every MCP tool. [obsidian-sync-mcp](https://github.com/advisories/GHSA-mx6p-3fg7-v6pj) · [todoist-mcp](https://github.com/advisories/GHSA-833v-v58w-294h) · [jupyter-mcp-server](https://github.com/advisories/GHSA-9x8x-crjq-g64h) · [k8s-mcp-server](https://github.com/advisories/GHSA-m932-63jc-4jqq)
- Socket's "Hardening GitHub Actions Against Insider Threats" (part 2) covers stolen maintainer tokens rather than malicious PRs: phishing-resistant 2FA, no long-lived tokens, rulesets restricting who can change .github/workflows/**, Actions execution protections, OIDC trusted publishing, a "Restrict deletions on all branches" ruleset that blocks the cover-tracks step, and alerts on config events (deploy key added, ruleset relaxed, repo flipped public). GitGuardian's React2STEAL write-up shows hijacked accounts quietly gaining scan.yml workflows. [Socket](https://socket.dev/blog/hardening-github-actions-against-insider-threats) · [GitGuardian](https://blog.gitguardian.com/react2steal-hijacked-github-accounts-exploit-react2shell-and-publish-stolen-secrets/)

**Tasks for the planning agent**

- [x] Bump the Gradle wrapper 9.9.1 to 9.9.2 and commit the regenerated wrapper jar and distributionSha256Sum — the patch fixes four High build-tool vulnerabilities (SFTP host keys, snapshot dependency verification, TestKit temp dir, daemon registry). Run ./gradlew wrapper --gradle-version=<ver> in the wrapper (examples/android/gradle/wrapper/). Label: `[AGENT][LOCAL]` · Priority: P2 · https://docs.gradle.org/9.9.2/release-notes.html (synced to BUILD_PLAN)
- [x] Point the /ux-review checklist and docs/UX_LAW.md at WCAG 2.2 AA / EN 301 549 v4 and add the 2.2-only criteria (target size minimum, focus not obscured, dragging alternatives, accessible authentication, redundant entry) — APB is the template every repo inherits, and the new children (prism-mail, open-fences) start from it; EU legal pressure on hobby FOSS is low. Label: `[AGENT][LOCAL]` · Priority: P3 · https://www.etsi.org/newsroom/press-releases/etsi-advances-digital-accessibility-across-europe-with-two-standards/ (synced to BUILD_PLAN)
- [x] Add a "local HTTP MCP servers" rule to docs/MCP_RECIPES.md: prefer stdio; if a server must speak HTTP, bind loopback, validate Host and Origin, and require a token even in "local" mode — children such as selfchronicle copy this pattern, and the MCP guidance covers pinning but not transport. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/advisories/GHSA-mx6p-3fg7-v6pj (synced to BUILD_PLAN)
- [x] Add a "Restrict deletions" default-branch ruleset and a workflow-path restriction (.github/workflows/**) to the template's repo-hygiene guidance (docs/REPO_HYGIENE.md) so children set them up at init — they block the cover-tracks and silent-workflow steps of a stolen-token takeover at no Actions cost. Label: `[AGENT][LOCAL]` · Priority: P3 · https://socket.dev/blog/hardening-github-actions-against-insider-threats (synced to BUILD_PLAN)

## 2026-11-25

**News and updates**

- uv 0.13.10 (Nov 24) fixes [GHSA-vjvj-3m3f-fgmm](https://github.com/astral-sh/uv/security/advisories/GHSA-vjvj-3m3f-fgmm) (Low): a crafted ZIP wheel or sdist can install different file contents under uv than under pip, because the two disagree on ZIP data-descriptor sizes. Exploitation needs someone to install an attacker-controlled distribution; PyPI now rejects many of these malformed ZIPs, but local and third-party indexes may not. The open template pin still cites 0.13.8. [0.13.10](https://github.com/astral-sh/uv/releases/tag/0.13.10)

- GitGuardian planted AWS keys in Docker Hub images and saw bots use them in 7.86 seconds; they also argue that provider Zero Data Retention is not a control, because bait prompts leaked keys from three AI providers and those keys were tested within hours. The practical fixes are .dockerignore (so `.gitignore` secrets do not land in image layers), agent-config hygiene, and redaction before a prompt leaves the laptop. [Docker Hub write-up](https://blog.gitguardian.com/docker-hub-secrets-ai-agentsuntitled/) · [ZDR write-up](https://blog.gitguardian.com/zero-data-retention-ai-prompts/)

- Vercel and shadcn released UI SDK, a library of UI behaviors (popup, selection, typeahead, and similar) that agents can compose into components and then operate without clicking through a screenshot. Better Stack's write-up notes that UI SDK can mark a control as needing a person, and in their test UI-SDK agents asked first, but ordinary browser-tool agents clicked through because they never see the mark. [UI SDK](https://ui-sdk.dev) · [GitHub](https://github.com/vercel-labs/ui) · [Better Stack](https://www.youtube.com/watch?v=ubK6Q53jKg8)

**Tasks for the planning agent**

- [x] Bump uv pins in template tooling to 0.13.10 or later (supersedes the older 0.13.8 pin) — rejects ZIP members whose descriptor size disagrees with the central directory, so uv and pip cannot be tricked into installing different bytes from the same archive. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/astral-sh/uv/security/advisories/GHSA-vjvj-3m3f-fgmm (synced to BUILD_PLAN)

- [x] Add a template rule that agent and CI Docker builds must use a `.dockerignore` that excludes `.env`, credential files, and agent config, and that `/verify` (or a pre-commit check) flags those paths in image build contexts — `.gitignore` does not apply to `docker build`, and bots are scraping public images for keys in seconds. Label: `[AGENT][LOCAL]` · Priority: P3 · https://blog.gitguardian.com/docker-hub-secrets-ai-agentsuntitled/ (synced to BUILD_PLAN)

- [x] Evaluate UI SDK (and its 'needs a person' mark) as an optional recipe for agent-driven settings and approval UIs in the template — useful if descendants start shipping agent-operated interfaces, and the mark is only honored by agents that speak UI SDK. Label: `[AGENT][LOCAL]` · Priority: P3 · https://ui-sdk.dev (synced to BUILD_PLAN)

## 2026-11-26

**News and updates**

- Vite 8.4.0 shipped Nov 26, and Vite's support policy now covers only 8.x, 7.3 and 6.4. iris resolves vite 5.4.21 through vitest ^2.1.8 in every workspace (pnpm-lock: vite@5.4.21, vitest@2.1.9). Vite 5 is out of support, falls inside the "<= 6.4.3" ranges of the October dev-server advisories (e.g. GHSA-rq7h-c2jc-7f22 fs.allow bypass), and has no patched 5.x. The APB examples (vitest ^5) are already fine. [Vite releases / support](https://vite.dev/releases) · [v8.4.0](https://github.com/vitejs/vite/releases/tag/v8.4.0)

- apps/phone/android's Gradle wrapper is 8.14.3 (verified in gradle-wrapper.properties today), below 8.14.8, which fixes four High-severity issues (SFTP host keys, snapshot dependency verification, TestKit temp dir, daemon registry) from the Nov 20 brief. iris was created after that brief, so it never got the task. examples/android is already on 9.9.2. [8.14.8 release notes](https://docs.gradle.org/8.14.8/release-notes.html)

- Capacitor fixed a high-severity advisory on Nov 25 ([GHSA-jjx3-p5hf-mvvc](https://github.com/ionic-team/capacitor/security/advisories/GHSA-jjx3-p5hf-mvvc), internal proxy routes and path traversal) plus an Android crash bug ([GHSA-2wpp-cw6c-mj9q](https://github.com/ionic-team/capacitor/security/advisories/GHSA-2wpp-cw6c-mj9q)). These are repository-only advisories that Dependabot will not flag. News only for iris: apps/phone already resolves @capacitor/* 8.6.3, the patched release. [8.6.3](https://github.com/ionic-team/capacitor/releases/tag/8.6.3)

- Google Antigravity 2.35.0–2.35.2 (Nov 23–25) adds a built-in Conversation Management API (create/list/inspect/rename/pin/archive/tag/delete local conversations), unlimited local history, auto-resume after restart, and mid-turn model switching. iris's adapter-antigravity drives Antigravity over CDP (:9000); a supported conversation API may be a sturdier path for history and thread listing. [Antigravity changelog](https://antigravity.google/docs/changelog)

- Conductor moved its agent-workspace desktop app from Tauri to Electron (0.95.0, Nov 16; numbers posted Nov 24), keeping its Rust local server: workspaces open 71% faster, startup-to-render is 4.6x faster and RAM is 35% lower, while the download grew from about 200 MB to about 500 MB. A real-world counterpoint to "Tauri is always lighter": measure cold start and RAM on the real WebView (WebKitGTK on Linux, WebView2 on Windows) rather than assume. [Conductor 0.95.0](https://www.conductor.build/changelog/0.95.0-agents-that-manage-your-local-workspaces) · [X post](https://x.com/charlieholtz/status/2125351294965805147)

**Tasks for the planning agent**

- [x] Upgrade the iris workspaces from vitest 2.1.8 to vitest 5 (pulls a supported Vite 8) — The lockfile's vite 5.4.21 is out of support and matches the October Vite dev-server advisories, with no patched 5.x. Label: `[AGENT][LOCAL]` · Priority: P2 · https://vite.dev/releases (synced to BUILD_PLAN)
- [x] Bump the apps/phone Android Gradle wrapper from 8.14.3 to 8.14.8 and commit the regenerated wrapper jar and distributionSha256Sum — 8.14.8 carries four High-severity fixes from the Nov 20 brief, which predates this repo. Label: `[AGENT][LOCAL]` · Priority: P2 · https://docs.gradle.org/8.14.8/release-notes.html (synced to BUILD_PLAN)
- [x] Evaluate Antigravity's Conversation Management API for adapter-antigravity thread listing and history — A documented API is less likely to break with each Antigravity UI release than CDP scraping. Label: `[AGENT][LOCAL]` · Priority: P3 · https://antigravity.google/docs/changelog (synced to BUILD_PLAN)

## 2026-11-27

**News and updates**

- pnpm [12.24.0](https://github.com/pnpm/pnpm/releases/tag/v12.24.0) (Nov 26, on `next-12`) now parses package tarballs the way npm does or refuses them, closing a gap where ambiguous tar headers could install different files under pnpm than npm. iris pins `packageManager: pnpm@9.15.9` (also in ci.yml), and the 9.x line is outside every patched range of pnpm's high-severity install advisories: tarball `name` escape → arbitrary file write ([GHSA-vq4v-j7r6-jq4m](https://github.com/pnpm/pnpm/security/advisories/GHSA-vq4v-j7r6-jq4m)), lockfile depPath virtual-store traversal ([GHSA-c59q-g84q-2gj5](https://github.com/pnpm/pnpm/security/advisories/GHSA-c59q-g84q-2gj5)), and manifest identity spoof running attacker lifecycle scripts ([GHSA-5wx6-mg75-v57r](https://github.com/pnpm/pnpm/security/advisories/GHSA-5wx6-mg75-v57r)), fixed only in 10.34.x and 11.x. pnpm 9 also runs dependency lifecycle scripts by default and CI installs without `--ignore-scripts`; a maintained pnpm turns on default build-script blocking, which matters for a host that holds agent and pool credentials.

- Catch-up (published Nov 23–24, missed earlier): LiteLLM posted about ten proxy [security advisories](https://github.com/BerriAI/litellm/security/advisories), all fixed by [1.111.0](https://pypi.org/project/litellm/1.111.0/). Two are high: client-side `api_base` deployment poisoning (GHSA-m8fp-3f3g-j5p7, fixed 1.103.0) and a JWT/SSO email-fallback sign-in as another user (GHSA-w5h5-479w-p5hx, fixed 1.111.0); others cover router fallbacks reaching disallowed models, unhashed virtual keys and Authorization/Cookie headers in spend logs, and an unauthenticated /public/mcp_hub. iris runs LiteLLM on 127.0.0.1 only, but packages/pool, packaging/*/build-*.mjs and iris.service pin no LiteLLM version, so the optional MSI/deb component could install an affected release.

- MCP reference servers [v2.6.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.6.0) (Nov 27) fixes six more `mcp-server-git` holes (Git LFS running programs from a repo's `.git/config` GHSA-6663-fm5v-gqm5, `git_remote` credential leak GHSA-wvv2-676g-r57j, `repo_path` env-var expansion GHSA-f33v-89w7-f9vc, `git_merge` overwriting an ignored `.env`), a `server-memory` symlink bug (GHSA-48j5-hj63-c82c), the rest of the `mcp-server-fetch` robots.txt fix, and a Windows junction race in `server-filesystem`. Fixed versions: git and fetch 2026.11.27, memory 2.2.2, filesystem 2.4.1; date-versioned installs won't upgrade on their own. MCP Inspector [2.17.0](https://github.com/modelcontextprotocol/inspector/releases/tag/2.17.0) / [1.0.7](https://github.com/modelcontextprotocol/inspector/releases/tag/1.0.7) block NAT64 / IPv4-in-IPv6 addresses that reached cloud metadata (GHSA-v2gx-m79c-pvxj). iris's vendored `.cursor/mcp-allowlist.json` / docs/MCP_RECIPES.md copy still says 2026.11.18 / 2.4.0; pull the bump from APB once it lands.

- Antigravity CLI [1.5.18](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.18) (Nov 26) makes permission rules and approval prompts apply to files reached via `file:///` URIs, and [1.5.17](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.17) fixed Gemini Enterprise / model-gateway sessions bypassing deny rules on `.git`, `.env`, `hooks.json` and `mcp_config.json`. News only: iris drives the Antigravity IDE over CDP, not `agy` (`agy acp` is only a noted alternative), so this is tool hygiene: update `agy` wherever it's installed. (Antigravity-Remote, where this would have landed, is now archived.)

**Tasks for the planning agent**

- [x] Move iris from pnpm 9.15.9 to a maintained pnpm (11.29.x or 12.x) in packageManager and ci.yml, with an explicit allowlist of deps that need build scripts — 9.x gets no fixes for the high-severity pnpm install advisories (file write outside node_modules, lifecycle-script spoofing) and misses 12.24's tarball-parsing fix. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/pnpm/pnpm/security/advisories/GHSA-vq4v-j7r6-jq4m (synced to BUILD_PLAN)
- [x] Set a LiteLLM floor of >=1.111.0 for pool mode (generated config, MSI/deb optional component, docs) and turn off client-supplied api_base and prompt/header logging in the generated config — Pool keys and budgets are exactly what the Nov 23–24 LiteLLM advisories expose, and nothing stops an old LiteLLM from being installed. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/BerriAI/litellm/security/advisories (synced to BUILD_PLAN)
- [x] Bump the vendored MCP optional_min_pins / MCP_RECIPES table to the servers v2.6.0 versions (or pull them from APB once it lands) — The vendored allowlist copy still says 2026.11.18 / 2.4.0. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/modelcontextprotocol/servers/releases/tag/v2.6.0 (synced to BUILD_PLAN)

## 2026-11-28

**News and updates**

- Dragos [canary study](https://www.dragos.com/blog/ai-supply-chain-security-canary-tokens): about 2 million prompts carrying unique canary AWS keys and URLs (July–November) showed at least three hosting providers whose prompt traffic was being stolen, marketplace resellers reading prompts through ordinary logging, and providers ignoring Zero Data Retention (ZDR) settings. OpenRouter says it was not breached, but it [offboarded three providers and removed 125 endpoints from ZDR eligibility](https://openrouter.ai/blog/announcements/data-processing-incidents-on-inference-providers/). iris's generated LiteLLM config (packages/pool/src/litellm.ts) sends no OpenRouter provider preferences, so OpenRouter's default data_collection "allow" applies with no ZDR restriction, and cost-aware routing favours exactly the cheap reseller legs Dragos flags. [Better Stack short](https://www.youtube.com/shorts/xA9NL6TvgeU) · [Ars Technica](https://arstechnica.com/security/2026/11/a-leaky-ai-supply-chain-is-exposing-secret-user-data-at-an-alarming-rate/) · [OpenRouter provider selection docs](https://openrouter.ai/docs/guides/routing/provider-selection)

**Tasks for the planning agent**

- [x] Default OpenRouter pool requests to provider data_collection "deny" and zdr true via the generated LiteLLM config, with a per-pool opt-out and a ZDR / may-retain label in the pool picker and cost estimate — Coding-agent prompts carry repo code and often secrets, and a cheapest-first router would otherwise land on the retaining or reseller endpoints Dragos caught leaking. Label: `[AGENT][LOCAL]` · Priority: P2 · https://openrouter.ai/blog/announcements/data-processing-incidents-on-inference-providers/ (synced to BUILD_PLAN)

## 2026-11-30

**News and updates**

- Google's Antigravity terms bar the pattern Iris shipped today. A Google maintainer [answered on antigravity-cli#1493](https://github.com/google-antigravity/antigravity-cli/issues/1493) that on consumer sign-in (Free, AI Plus/Pro/Ultra) a third-party app, agent harness or background task may not drive `agy acp` or `agy -p`, with no exception for personal single-account use; the [Antigravity FAQ](https://antigravity.google/docs/faq) warns this "can result in suspension or termination of your account". Paseo [removed its background `agy -p /usage` meter](https://github.com/getpaseo/paseo/pull/10953) on Nov 27 for exactly this reason, and this weekend's [X story on Google's Antigravity integration rules](https://x.com/i/trending/2127250273500328216) (Nov 30) repeats that third-party agents should use an API key. Iris main (cef48fb, b54343b, 6f5a946 on Nov 30) now runs Antigravity as an ACP CLI leg picked by the router and polls `agy -p "/usage"` automatically for the usage dial, and docs/help/CLI_SETUP.md recommends signing `agy` in with a personal Google account. The sanctioned route is `GEMINI_API_KEY` (gemini-api-key) or Google Cloud credentials.

- pnpm [12.25.0](https://github.com/pnpm/pnpm/releases/tag/v12.25.0) / [12.25.1](https://github.com/pnpm/pnpm/releases/tag/v12.25.1) (Nov 29) carry security fixes: tarball/git/directory deps with an invalid `name` (one that could pass for a registry package in the lockfile and `allowBuilds`) are refused, two URL deps can no longer share a virtual-store directory, and Unix store lock files open relative to a verified directory handle. Separately, [GHSA-vhr2-359g-qgjm](https://github.com/pnpm/pnpm/security/advisories/GHSA-vhr2-359g-qgjm) (High, Nov 28) lets a crafted `pnpm-lock.yaml` run lifecycle scripts in CI on pnpm 11.5.3–11.28.4 (fixed 11.28.5). Iris is still on pnpm 9.15.9, and its open lane row already plans the move.

**Tasks for the planning agent**

- [x] Stop driving `agy` on consumer Google sign-in: drop the background `agy -p "/usage"` poll and keep the Antigravity CLI leg off (never router-picked) unless `GEMINI_API_KEY` or Google Cloud auth is configured, and fix CLI_SETUP.md's personal-account advice — Google says third-party apps and background tasks driving agy on consumer OAuth breach Additional Terms §6 and risk suspension of Edward's whole Google account. Label: `[AGENT][LOCAL]` · Priority: P1 · https://github.com/google-antigravity/antigravity-cli/issues/1493 (synced to BUILD_PLAN)
- [x] Target pnpm 12.25.1+ (or 11.29.x, already past GHSA-vhr2-359g-qgjm) in the open pnpm upgrade row — 12.25.0 adds lockfile-spoofing and store-lock hardening, and 11.5.3–11.28.4 have a High lockfile code-execution bug, so "any 11.x" is no longer a safe target. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/pnpm/pnpm/releases/tag/v12.25.0 (synced to BUILD_PLAN: lane row retargeted)

## 2026-12-01

**News and updates**

- Cursor is now Grok Build ([announcement](https://grok.com/news/cursor-is-now-grok-build), [Cursor forum](https://forum.cursor.com/t/cursor-is-now-grok-build/179623), Nov 30). The Cursor desktop app becomes the Grok Build desktop app, and its Agents Window was rewritten from scratch: it is no longer built on the IDE's VS Code internals and runs heavy work in worker threads (open beta now, wider rollout over the coming weeks). The Cursor CLI's agent harness moves into the Grok Build TUI; command-line and API automations that call `agent` keep working, and `@Cursor` tags in Slack/GitHub/Linear/Jira become `@Build` from Dec 7. Iris's Cursor adapter drives the Agents Window and workbench pages over CDP (packages/adapter-cursor/src/cdp.ts, bridge-cdp.ts, busy-cdp.ts, model-picker-cdp.ts), looks for `Cursor.exe` under `Programs\cursor` (workspace-cdp.ts), and refreshes Cursor's session token via api2.cursor.sh for the usage meter (packages/usage/src/session-db.ts), so the rewrite and rename can break page detection, selectors or paths without warning.

- Google rewrote Antigravity Additional Terms §6 on Nov 30 ([terms](https://antigravity.google/terms/), [9to5Google](https://9to5google.com/2026/11/30/google-antigravity-terms-account-bans/)). Running the unmodified Antigravity harness through its supported interfaces is now explicitly permitted: wrapping it in a third-party UI via Agent Client Protocol, calling it as a tool or subagent from another harness, and using the CLI in headless mode. Still banned: using Antigravity OAuth tokens or entitlements directly in other software, repurposing the harness as a raw model proxy for another agent loop or inference backend, and sharing or pooling one entitlement across users. Violations now suspend only Antigravity access, with an appeal path and no effect on the wider Google account. This supersedes the Nov 30 P1 lane row (based on antigravity-cli#1493) that planned to switch the ACP leg off on consumer sign-in and remove the `agy -p "/usage"` poll; that row has been retargeted below instead of being worked as written.

- cross-spawn 7.1.0 / 6.0.7 fix a critical Windows command injection ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), CVE-2026-137199, published to the advisory DB Dec 1). When a batch file such as `npm.cmd` or a global shim forwards its arguments, `cmd.exe` parses them a second time, and a crafted argument can break out of its quotes and run commands; the advisory notes that `options.shell` never escapes anything by design. Iris's lockfile has cross-spawn 7.0.6 (Capacitor CLI and eslint tooling). More directly, packages/adapter-claude/src/cli-runtime.ts spawns `claude.cmd` with `shell: true` on Windows and passes the phone prompt as an argument, so a prompt containing `&`, `|` or quotes is split or run by `cmd.exe` before Claude ever sees it.

- Capacitor 9.0.0 is GA ([Ionic blog](https://ionic.io/blog/capacitor-9-now-generally-available), [release](https://github.com/ionic-team/capacitor/releases/tag/9.0.0), Nov 30). On Android it requires AGP 9.4.1, Gradle 9.8.2, compileSdk/targetSdk 37 (Android 17) and minSdk 26, turns on R8 for release builds by default, and makes edge-to-edge and the System Bars plugin's native inset handling the default; the Cordova layer is now only bundled when a Cordova plugin is present ([update guide](https://capacitorjs.com/docs/updating/9-0)). apps/phone is on @capacitor/* 8.6.3 with compileSdk 36 and Gradle 8.14.3, so this is a planned migration rather than an urgent one.

**Tasks for the planning agent**

- [x] Re-verify the Cursor adapter against Grok Build: test CDP Agents-window/workbench detection and selectors against the rewritten Agents Window (open beta), check whether the desktop app's install path or exe name changed from `Programs\cursor\Cursor.exe`, and confirm the api2.cursor.sh token refresh and the `agent` CLI leg still work — The Agents Window no longer uses VS Code internals, so CDP page matching and DOM selectors may stop matching as the rollout reaches Edward's machine. Label: `[AGENT][LOCAL]` · Priority: P1 · https://forum.cursor.com/t/cursor-is-now-grok-build/179623 (synced to BUILD_PLAN)
- [x] Stop passing phone prompts through `cmd.exe` on Windows: spawn `claude.cmd` without `shell: true` (use cross-spawn >=7.1.0, which now quotes batch-file arguments, or send the prompt on stdin) and pin cross-spawn >=7.1.0 with a pnpm override — `cmd.exe` re-parses the prompt today, so `&`, `|` or quotes in a phone message can split it or run a command on the desktop. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/advisories/GHSA-ghv9-86vm-4v8m (synced to BUILD_PLAN)
- [x] Retarget the Nov 30 Antigravity lane row to the new §6 terms: keep the ACP leg and the headless `agy -p "/usage"` poll, and instead make sure Iris never reads or reuses agy OAuth tokens, never exposes Antigravity as a raw model in the LiteLLM pool, and never shares one sign-in across paired users; replace the account-ban warning in CLI_SETUP.md with those limits — The terms now explicitly allow ACP wrapping and headless CLI use, so switching the leg off would remove a permitted feature. Label: `[AGENT][LOCAL]` · Priority: P2 · https://antigravity.google/terms/ (synced to BUILD_PLAN: lane row retargeted)
- [x] Plan the Capacitor 8.6 → 9 migration for apps/phone: AGP 9.4.1, Gradle 9.8.2, compileSdk/targetSdk 37, minSdk 26, R8 in release builds and the edge-to-edge/System Bars inset default, using `npx cap migrate` and checking the generated Gradle files by hand — Capacitor 9 is the line that supports Android 17, and the AGP/Gradle jump is easier to schedule than to rush. Label: `[AGENT][LOCAL]` · Priority: P3 · https://capacitorjs.com/docs/updating/9-0

## 2026-12-02

**News and updates**

- Antigravity CLI [1.5.22](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.22) (Dec 2) adds an `agy usage` subcommand that reports account quota without starting a conversation, with the same output as `agy -p "/usage"` in text, `--output-format json|stream-json` and `--json`. Iris polls quota with `agy -p /usage --output-format json` (packages/usage/src/antigravity.ts) and already has to reject results where that call started a model turn (`num_turns > 0`), so the dedicated subcommand removes that failure mode. The same release previews one diff per edit hunk in `agy acp` permission prompts (the ACP leg will show more, smaller prompts), guides the agent toward PowerShell 5.1 syntax on Windows machines without pwsh, and fixes `agy mcp add` handling of `--` arguments.

- node-tar got 18 advisories on Dec 2 ([repo advisories](https://github.com/isaacs/node-tar/security/advisories), e.g. [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4)): symlink and hard-link containment bypasses that let a crafted archive write outside the extraction folder, PAX header parsing differentials, and several denial-of-service bugs. Almost all are fixed only in tar 8.0.0 (8.0.2 for the path-reservation DoS), which is a new major: ESM-only and Node >= 22. Iris's lockfile has tar 7.5.23, pulled in only by @capacitor/cli (build tooling, not the desktop host or phone app), so exposure is limited to archives the Capacitor CLI unpacks.

- pnpm [12.26.0](https://github.com/pnpm/pnpm/releases/tag/v12.26.0) (Dec 2) carries security fixes: lifecycle scripts now run with an absolute `/bin/sh` so a dependency's `sh` bin can't replace the shell, tarballs end where npm would stop reading them, and `pnpm view` strips control characters from registry metadata. A new pnpm advisory ([GHSA-xwqh-w7q3-hm98](https://github.com/pnpm/pnpm/security/advisories/GHSA-xwqh-w7q3-hm98), git-dependency symlinks importing files outside the clone) only affects 11.0.9–11.28.4. The open lane row to leave pnpm 9.15.9 already allows 12.25.1+; 12.26.0 is the better target now.

**Tasks for the planning agent**

- [x] Switch the Antigravity quota poll from `agy -p /usage --output-format json` to `agy usage --json` (CLI 1.5.22+), check that its JSON matches what parseAgyUsage expects, and keep the `-p /usage` call plus the started-a-model-turn guard as the fallback for older CLIs — the dedicated subcommand reads quota without opening a conversation, so the poll can no longer burn a turn. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.22 (synced to BUILD_PLAN)
- [x] When doing the cross-spawn pnpm override, try adding `tar` >=8.0.2 to the same overrides and confirm `npx cap sync` / `cap copy` for apps/phone still work (tar 8 is ESM-only and needs Node 22) — @capacitor/cli still asks for tar ^7, and 7.x has no fix for most of the Dec 2 advisories. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/isaacs/node-tar/security/advisories (synced to BUILD_PLAN, done: tar 8.1.0)

## 2026-12-03

**News and updates**

- Antigravity CLI [1.5.23](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.23) (Dec 3) adds the standard ACP `session/fork` method to `agy acp` (advertised as `sessionCapabilities.fork` in `initialize`), which branches an existing conversation into a new session that is ready for prompts without replaying the inherited history. It also changes the error for an unknown `sessionId` on `session/prompt`, `session/set_model`, `session/set_mode` and `session/set_config_option` from `-32602` to `-32002`, and approvals raised by an `Ask` rule now apply to that one call only. Iris's ACP turn already falls back to `session/new` on any `session/load` error (packages/adapter-acp/src/turn.ts), so the error-code change needs no fix.

- Claude Code [2.1.335](https://github.com/anthropics/claude-code/releases/tag/v2.1.335) (Dec 3) fixes the result of a running command going missing from the transcript when `claude -p` is stopped with SIGTERM, which is how Iris's Claude leg stops and steers a turn (`child.kill()` in packages/adapter-claude/src/cli-runtime.ts). It also adds an `Interrupt` hook event that says whether a person, another session or the system stopped a turn, and `/desktop` on Linux. News only: steer/cancel transcripts should be more complete on 2.1.335+.

**Tasks for the planning agent**

- [x] Offer "branch this chat" for ACP legs whose `initialize` reply advertises `sessionCapabilities.fork`, calling `session/fork` instead of replaying the thread into a new session, and hide it for agents that don't — Antigravity CLI 1.5.23 now supports the standard fork method, so a branch starts instantly without re-sending history. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.23 (synced to BUILD_PLAN)

## 2026-12-04

**News and updates**

- The NSA [advised an immediate move to post-quantum cryptography](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/) on Dec 2 after "frontier SI companies" disclosed new cryptanalysis, and Amazon, Anthropic, Apple, Cloudflare, Google, Meta, Microsoft, OpenAI and Oracle [backed it](https://www.anthropic.com/news/joint-statement-post-quantum-cryptography). No paper is out yet, but the advisory's inventory list names every elliptic curve except P-384/P-521 and EdDSA, which Filippo Valsorda [reads](https://words.filippo.io/nsa-advisory/) as 256-bit curves (P-256, X25519, Ed25519) being weaker than thought, while ML-KEM/ML-DSA are fine and X25519MLKEM768 hybrids are explicitly allowed; GitGuardian's [summary](https://blog.gitguardian.com/post-quantum-cryptography-anthropic-nsa/) adds that the separate Anthropic lattice papers (Nov 30) are impractical and don't affect ML-KEM. The joint NSA/CISA/ONCD statement says there is no immediate, widespread threat. Iris's end-to-end layer is exactly this kind of crypto: host X25519 keys (packages/host/src/keys.ts) and a SPAKE2+ ed25519 suite (packages/host/src/spake2-pair.ts) derive the session key that seals relay and tunnel traffic, so recorded traffic is the "harvest now, decrypt later" case. Tailscale [1.106.3](https://tailscale.com/changelog) (Dec 2) already adds ML-KEM-768 to WireGuard handshakes between 1.106+ peers, which covers Iris's Tailscale fallback path once both ends update. Better Stack covered it in [BREAKING: This is Not a Drill (RSA & Elliptic Curve)](https://www.youtube.com/watch?v=NQruQGdaxL8).

- Antigravity CLI [1.5.24](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.24) (Dec 4) fixes print-mode (`-p`) launches automatically resuming unrelated interrupted conversations in the background (restart auto-resume now only runs in headless server modes), and fixes the non-strict modes (default, accept-edits, auto) skipping the built-in protection of `.env`, `.git` and `~/.gemini`, explicit Ask rules and force_ask hooks during file reads and writes. Iris still polls quota with `agy -p /usage` and `agy -p /credits` (packages/usage/src/antigravity.ts) about every 10 minutes, so on older CLIs each poll was a launch that could quietly resume old work; the 12-02 row to switch to `agy usage` is no longer on the board.

- cross-spawn has a second Windows advisory ([GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), CVE-2026-137198, Dec 4): since 7.0.4 the ReDoS fix stopped doubling backslashes before a closing quote, so an argument like `C:\some\dir\\` can swallow or split the following arguments when a command runs through `cmd.exe`. Fixed in 7.1.0 / 6.0.7. News only: Iris's pnpm override already resolves cross-spawn 7.1.2.

- Codex CLI [0.174.0](https://github.com/openai/codex/releases/tag/rust-v0.174.0) (Dec 4) makes `codex exec` honor configured approvals for new chats, inherit the saved policy when resuming or forking, and decline requests that need interactive approval; Linux and Windows sandboxes now also enforce filesystem limits through symlinks and junctions. News only: headless Codex turns that relied on prompting may now be declined instead of hanging.

**Tasks for the planning agent**

- [x] Add a hybrid ML-KEM-768 step to the phone-to-host session key (mix an ML-KEM shared secret into the key that SPAKE2+ yields, e.g. with @noble/post-quantum, keeping SPAKE2+ for code authentication) and write down every 256-bit curve Iris uses (host X25519 keys, SPAKE2+ ed25519 suite) — the NSA's Dec 2 advisory points at 256-bit elliptic curves, and Iris's relay and tunnel traffic can be recorded now and decrypted later. Label: `[AGENT][LOCAL]` · Priority: P2 · https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/ (synced to BUILD_PLAN)
- [x] Move the Antigravity quota poll off `agy -p` to `agy usage --json` (keep `-p` only as a fallback) and warn in leg setup when `agy --version` is older than 1.5.24 — before 1.5.24 every `agy -p` launch could resume unrelated interrupted conversations in the background and non-strict modes skipped `.env`/`.git` protections, and Iris launches `agy -p` on every quota poll. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.24 (synced to BUILD_PLAN)

## 2026-12-05

**News and updates**

- LiteLLM [GHSA-mr5r-2ffj-28wp](https://github.com/BerriAI/litellm/security/advisories/GHSA-mr5r-2ffj-28wp) (high, Dec 5): the Gemini managed-agents routes under `/v1beta/agents` skipped the proxy's checks on caller-supplied fields, so anyone holding a valid key could make the proxy fetch an arbitrary host (including internal services) and read the reply. Affected: 1.87.0 up to 1.108.25 and 1.109.0 up to 1.112.2; fixed in 1.108.25 (LTS) and 1.112.2. Iris's pool floor is `LITELLM_MIN_VERSION = "1.111.0"` (packages/pool/src/litellm.ts, mirrored in the MSI/deb metadata and start-litellm.ps1), which sits inside the affected range. The proxy listens on 127.0.0.1 and only Iris holds a key, so practical risk is low, but the floor currently points users at a vulnerable build.

- MCP reference servers [v2.7.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0) (Dec 5) fix 32 more advisories: 20 in `mcp-server-git` 2026.12.5 (5 critical, e.g. a repo's `gpg.program`, submodule filter drivers or a hidden `.git` filter running programs during `git_merge`/`git_add`, plus several `--repository` escapes through symlinks and hard links), 5 in `@modelcontextprotocol/server-filesystem` 2.4.2 (`--read-only-dir` bypasses), 4 in `mcp-server-fetch` 2026.12.5 (memory blowups and hangs), 2 in `server-memory` 2.2.3 and 1 in `server-everything` 2.4.1. MCP Inspector [2.18.0](https://github.com/modelcontextprotocol/inspector/releases/tag/2.18.0) and [1.0.8](https://github.com/modelcontextprotocol/inspector/releases/tag/1.0.8) now escape server-supplied terminal control characters (GHSA-2mr9-588x-f57x), and 1.0.8 also stops the MCP App sandbox proxy sending host messages to a frame on another origin. Iris's `.cursor/mcp-allowlist.json` still pins the 2026.11.27 / 2.4.1 / 2.4.0 releases and docs/MCP_RECIPES.md still names Inspector ≥2.16.0 / ≥1.0.6.

- cross-spawn has a third Windows advisory ([GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f), CVE-2026-137197, high, Dec 4): the 7.1.0 batch-file escaping fix is skipped when the command contains quotes, spaces, `,`, `;` or `=` (for example `spawn('npm install', args)`, which runs `npm.cmd`), so `cmd.exe` can still be tricked into running other commands. Fixed in 7.1.1 / 6.0.8. The lockfile already resolves 7.1.2, but the pnpm override in package.json still says `>=7.1.0`.

- Chrome will [stop trusting TLS chains that include an ECDSA P-256 CA](https://blog.google/security/keeping-https-connections-safe-in-chrome/) from March 15, 2027 (Chrome 164+; [CCADB notice](https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o), Dec 3). It covers about 25% of current certificates (330 intermediates and 3 roots from 8 CA owners); leaf keys on P-256 still work for now, and Google again recommends X25519MLKEM768 key agreement. News only for Iris: the Cloudflare tunnel and any hosted phone UI get their certificates from Cloudflare/GitHub, so watch for their chain change rather than act, but it adds weight to the open ML-KEM hybrid row.

- Antigravity CLI [1.5.25](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.25) (Dec 5) adds `autoReview` metadata to `agy acp` (advertised in `initialize` and attached to `tool_call` and `session/request_permission` in auto and accept-edits modes) so ACP clients can tell auto-approved tool calls from escalated ones and see what triggered the escalation. It also makes user and workspace `PreToolUse` hooks fail open on errors (missing binary, timeout, bad JSON); a deny now needs exit 0 with `{"decision": "deny"}`. Iris drives Antigravity through `agy acp`.

- Android 18 [Beta 1](https://developer.android.com/blog/posts/the-first-beta-of-android-18) (Dec 4, API 38, platform stability targeted for February) adds per-process soft memory limits for processes running a service with no visible UI: crossing the limit doesn't kill the app, but the kernel evicts cold pages and swaps idle heap, so a bloated background process slows down. Iris's `IrisLinkService` holds the host socket in the background as a `dataSync|remoteMessaging` foreground service in the same process as the Capacitor WebView.

**Tasks for the planning agent**

- [x] Raise the LiteLLM pool floor from 1.111.0 to 1.112.2 (accept 1.108.25 LTS) in packages/pool/src/litellm.ts, the MSI/deb metadata, start-litellm.ps1 and docs/THREAT_MODEL.md — the current floor sits inside the range hit by GHSA-mr5r-2ffj-28wp, which lets any key holder make the proxy fetch arbitrary hosts. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/BerriAI/litellm/security/advisories/GHSA-mr5r-2ffj-28wp (synced to BUILD_PLAN)
- [x] Raise MCP optional_min_pins and the MCP_RECIPES table to mcp-server-git/mcp-server-fetch 2026.12.5, server-filesystem 2.4.2, server-everything 2.4.1 (server-memory 2.2.3 if listed) and the Inspector floor to >=2.18.0 / >=1.0.8 — v2.7.0 fixes 32 advisories (5 critical in mcp-server-git) and the template's documented safe floors are now all vulnerable. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0 (synced to BUILD_PLAN)
- [x] Raise the cross-spawn pnpm override in package.json from >=7.1.0 to >=7.1.1 — 7.1.0 still allows command injection through `cmd.exe` when the command string has quotes or spaces, and the override is what keeps a future lockfile refresh from sliding back. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/advisories/GHSA-w3gc-668g-rf8f (synced to BUILD_PLAN)
- [x] Show Antigravity's ACP `autoReview` metadata on the phone (mark auto-approved vs escalated tool calls and the escalation reason) when the CLI is 1.5.25+ — it tells the phone user which steps ran without asking, using data the CLI now sends anyway. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.25 (synced to BUILD_PLAN)
- [x] Run the phone app on an Android 18 Beta 1 emulator with the WebView backgrounded and check that `IrisLinkService` keeps the socket alive under the new soft memory limit (dumpsys meminfo Memory Budget), releasing WebView caches on background if needed — the link service shares a process with the WebView, which is the pattern the new limits target. Label: `[AGENT][LOCAL]` · Priority: P3 · https://developer.android.com/blog/posts/the-first-beta-of-android-18 (synced to BUILD_PLAN)

## 2026-12-06

**News and updates**

- Microsoft's [Freehand](https://arxiv.org/abs/2612.02442) (arXiv, Dec 1; code at [microsoft/FreeHand](https://github.com/microsoft/FreeHand), MIT) is an agent harness built on one rule: give the model a single `bash(command, timeout_s)` tool, its own editable memory (`transcript.json`) and a per-turn cost and time meter, and let it decide everything else. The paper reports it beat the first-party harnesses of Codex, Claude Code and Gemini CLI in all 11 tested settings with frontier models, by 5.1 points on average at 49% lower cost, while the first-party harnesses win again with lower-tier models. For Iris this is inspiration, not a threat: it is a data point for the cost-aware routing idea (frontier model on a thin harness vs. weaker model on a heavy one) and for showing a live cost/time meter next to each session on the phone.

- Google upgraded Antigravity [remote (cloud) agents](https://9to5google.com/2026/12/05/google-antigravity-5-million-users/) (Dec 4-5): they now get `/swarm` (parallel cloud agents on a shared board), an interactive terminal inside the cloud sandbox, Git review/commit/push, per-repo setup scripts, uploaded skills, a built-in browser, 80+ plugins, scheduled automations, and a bring-your-own-credentials mode where API keys are kept out of the sandbox and injected by a proxy only on requests to allowed hosts. Google also reset the Gemini quota for everyone on Dec 5 and says Antigravity has 5 million weekly users. News only for Iris: it drives local sessions through `agy acp`, and none of this is announced for the CLI/ACP surface; the proxy-injected credentials match the pattern Iris already uses for pool keys.

- Chrome's hybrid post-quantum key share makes the TLS ClientHello about 1.7 KB, so it no longer fits one 1,500-byte packet. Google's own [post](https://blog.google/chromium/advancing-our-amazing-bet-on-asymmetric/) says the split costs about a 4% median latency increase, and a [Dec 5 write-up](https://xetera.dev/article/post-quantum-crypto-is-breaking-gov-censors) (summarised by Better Stack's [short](https://www.youtube.com/shorts/2GfFj0E8ZP0)) shows one Turkish ISP's censoring middlebox failing open on the split about 5% of the time; the same split can make older firewalls reset or drop the handshake instead. It is one author's tests on two ISPs, so treat the numbers as anecdotal. For Iris, a Chrome user on an old middlebox could see connection resets when opening the phone PWA or relay through a tunnel, and the open ML-KEM row will add more of the same size growth to Iris's own handshake.

**Tasks for the planning agent**

- [x] Add a short troubleshooting note (docs and the PWA's connection-failed help) that Chrome's ML-KEM key share splits the TLS ClientHello across two packets and some older firewalls/DPI boxes reset those connections; the workaround is another browser, a different network, or a Cloudflare/Tailscale path. Label: `[AGENT][LOCAL]` · Priority: P3 · https://blog.google/chromium/advancing-our-amazing-bet-on-asymmetric/ (synced to BUILD_PLAN)
- [x] Review Freehand's design (one bash tool, editable memory file, per-turn cost/time meter) and decide whether Iris's cost chip should show per-turn cost and time for each leg, and whether a thin-harness frontier-model route belongs in the cost-aware routing presets. Label: `[AGENT][LOCAL]` · Priority: P3 · https://arxiv.org/abs/2612.02442 (synced to BUILD_PLAN)

## 2026-12-07

**News and updates**

- OpenAI and Anthropic [confirmed on Dec 5](https://openai.com/index/joint-statement-recent-advances-cryptography/) that they separately found the "frontier SI" cryptography weaknesses behind the NSA's Dec 2 advisory: flaws in the underlying mathematics of some widely used internet cryptography, found while testing unreleased models, reported to the US government, with methods withheld. They say NIST's post-quantum standards are unaffected, there is no immediate public threat, and both are pulling their own PQC migrations forward to the first half of 2027. They still name no algorithm; [SecurityWeek](https://www.securityweek.com/openai-anthropic-confirm-cryptographic-flaws-as-browsers-move-away-from-p-256/) (Dec 7) adds that Microsoft will remove trust in P-256 roots from its Windows Trusted Root Program in February 2027 (Chrome and Edge distrust P-256 CA keys in March), that Mozilla now assumes at least one widely deployed asymmetric cryptosystem could be within reach of well-resourced state actors, and that Chrome and Mozilla recommend X25519MLKEM768 on servers. Nothing here changes the earlier read for Iris: its pairing and session crypto is 256-bit-curve based (X25519 in packages/host/src/keys.ts, SPAKE2+ ed25519 in packages/host/src/spake2-pair.ts), so the open ML-KEM hybrid row stays the right place to act and no new task is needed. Better Stack covered it in the short [OpenAI and Anthropic Found Weaknesses in Web Crypto](https://www.youtube.com/shorts/FbnJ549PtT0).

## 2026-12-08

**News and updates**

- pnpm [12.28.0](https://github.com/pnpm/pnpm/releases/tag/v12.28.0) (Dec 7) carries a security fix: crafted JSON, such as a malicious registry response, could bypass pnpm's JSON nesting limit and crash it with a stack overflow ([RUSTSEC-2026-0650](https://rustsec.org/advisories/RUSTSEC-2026-0650)). It also strips control characters from project paths in its output and starts warning about `pnpm-workspace.yaml` settings that pnpm 13 will not read. Iris pins `pnpm@12.25.1` in package.json; its workspace file only uses `allowBuilds` and `overrides`, neither of which is on the pnpm 13 deprecation list.

- The Agent Client Protocol schema [v1.36.0](https://github.com/agentclientprotocol/agent-client-protocol/releases/tag/schema-v1.36.0) (and v2.0.0-beta.5, Dec 7) adds an unstable `quota/status` method and `quota/status_update` notification ([PR #3069](https://github.com/agentclientprotocol/agent-client-protocol/pull/3069), [Quotas and Limits RFD](https://agentclientprotocol.com/rfds/quotas-and-limits)). An agent that advertises `quota: {}` in its capabilities can report pools of meters (used percent, used/limit/remaining, unit, window, `resetsAt`, ok/warning/exceeded), and `-32003` becomes the "quota exceeded" error code. Iris's ACP adapter currently reports `quotaReporting: false` (packages/adapter-acp/src/capabilities.ts) and gets Antigravity quota from `agy usage --json`, so this is the standard way ACP legs could feed the cost-aware router once agents implement it.

- Agent CLI updates Iris drives: Antigravity CLI [1.5.26](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.26) (Dec 8) makes `agy acp` load client-configured MCP tools lazily by default and allows HTTP MCP servers in single-process mode; Iris starts ACP sessions with `mcpServers: []`, so nothing changes for it. Claude Code [2.1.339](https://github.com/anthropics/claude-code/releases/tag/v2.1.339) (Dec 7) warns that auto mode's built-in safety check is ending for sessions that don't get the server-side check (typically sessions behind a gateway); Iris launches Claude with `acceptEdits`, `bypassPermissions` or `plan`, not auto mode, so its pool route through LiteLLM is unaffected. The same release fixes the first message after a pause or resume sometimes being sent and counted twice toward usage, which could have inflated Claude usage figures Iris reads.

- Better Stack's short [Show Claude Code a Bug Instead of Explaining It](https://www.youtube.com/shorts/syIVgNNrVwY) covers [Clipy](https://clipy.online/docs/claude-code), a Claude Code plugin that turns a screen recording into a plain-Markdown `recording.arec` file (timestamped transcript, clicks and pointer positions, one screenshot per key moment) so the agent reads a few frames instead of the whole video; the AREC spec is CC0 ([plugin repo](https://github.com/clipy-recorder/claude-code-screen-recorder)). Inspiration only: Iris already analyzes `.mp4` attachments, and an AREC-style key-moment digest is a cheap way to hand a phone screen recording to a coding leg.

**Tasks for the planning agent**

- [x] Bump `packageManager` to `pnpm@12.28.0` (or later 12.x) and the `pnpm/action-setup` `version: 12.25.1` pin in .github/workflows/ci.yml — it fixes a crash that a malicious registry response could trigger and hardens install output, at no config cost for Iris. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v12.28.0 (synced to BUILD_PLAN)
- [x] Teach the ACP adapter to read the unstable `quota/status` method and `quota/status_update` notification when an agent's `initialize` reply advertises `quota`, map its pools/meters into the router's quota view, and treat error `-32003` as quota exceeded — it gives the cost-aware router live quota for ACP legs without per-CLI scraping. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/agentclientprotocol/agent-client-protocol/pull/3069 (synced to BUILD_PLAN)

## 2026-12-09

**News and updates**

- Antigravity CLI [1.5.27](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.27) (Dec 9) adds multimodal prompts to `agy acp`: `initialize` now advertises `promptCapabilities.audio`, and `session/prompt` accepts inline `audio` blocks plus embedded `audio/*`, `video/*` and `application/pdf` resources, rejecting malformed or oversized media up front with JSON-RPC `-32602`. The same release stops `PreToolUse` hooks that return `ask`/`deny` from being silently allowed on some tools (they are now denied in headless `-p` runs), blocks shell commands and plugin sidecars from calling sign-in, plan/project selection and user-data deletion on the CLI's local server, and stops CLI startup from overwriting `~/.gemini/config/projects/default-cli-project.json`. Iris's ACP adapter reports `imageInput: false` (packages/adapter-acp/src/capabilities.ts) and does its own .mp4/.pdf attachment analysis, so the Antigravity leg could now take those files natively.

- OpenAI Codex CLI [0.175.0](https://github.com/openai/codex/releases/tag/rust-v0.175.0) (Dec 9) removes the legacy `codex cloud` and `codex apply` commands (use `codex exec --cloud`) and deprecates `-c`/`--config` for anything but legacy keys. Iris starts Codex as `codex acp` (packages/host/src/codex-leg.ts) and installs it with `npm install -g @openai/codex`, so nothing breaks; `/status` now also shows rate limits reported by custom model providers.

- Cursor published [GHSA-9c7f-cw7v-hw39](https://github.com/cursor/cursor/security/advisories/GHSA-9c7f-cw7v-hw39) (Dec 4, high, CVSS 7.8): before 3.32.25, Cursor Desktop did not consistently enforce extension signature verification for extensions installed from outside the official marketplace, so a malicious VSIX could run with the user's privileges. Iris drives the desktop Cursor app on the host PC, so keep that install at 3.32.25 or later; no code change.

**Tasks for the planning agent**

- [x] Let the Antigravity ACP leg send audio, video and PDF attachments as ACP prompt resources when `agy`'s `initialize` reply advertises them, instead of Iris's own extraction, and surface `-32602` media rejections in the run card — Antigravity CLI 1.5.27 accepts these resources natively in `agy acp`, which gives the model the real file and saves Iris a pre-processing step. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.27 (done as #17)

## 2026-12-10

**News and updates**

- Antigravity CLI [1.5.28](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28) (Dec 10) adds top-level `agy login` (browser OAuth with an automatic paste-code fallback over SSH or headless Linux; `--no-browser`), `agy login --status` (exit 0 when signed in, 1 otherwise) and `agy logout`. It also fixes `agy acp` (including `--process-per-session` workers) auto-resuming unrelated interrupted conversations on startup, which could race with `session/resume`; makes `agy usage` / `-p "/usage"` JSON omit `remaining_amount`/`remaining_fraction` when a bucket has no data instead of reporting 0 (Iris's parsers in packages/usage/src/antigravity.ts and packages/host/src/antigravity-quota.ts already treat a missing fraction as unknown); adds per-turn `session/fork` via step-keyed `messageId`; and binds pre-registered MCP OAuth clients to their canonical HTTPS server URLs. Iris's CLI catalog (packages/host/src/cli-setup-catalog.ts) still checks Antigravity sign-in with an ACP handshake (`signInCheck: { kind: "acp" }`) and signs in by launching bare `agy`.

- Claude Code [v2.1.341](https://github.com/anthropics/claude-code/releases/tag/v2.1.341) (Dec 9) adds `customHeadersHelper`, a setting for a command that adds HTTP headers to model requests, for gateways that need a short-lived token, and fixes remote MCP servers asking to sign in again when several sessions use them, images being dropped from conversations, and resumed `claude -p` sessions missing earlier messages. Useful if the LiteLLM pool (ANTHROPIC_BASE_URL) ever moves to short-lived keys; news only.

- ACP schema [v1.37.0](https://github.com/agentclientprotocol/agent-client-protocol/releases/tag/schema-v1.37.0) / Rust crate v1.24.0 (Dec 9) stabilize session titles and add ACP error codes for MCP-over-ACP binding failures (unstable). News only.

**Tasks for the planning agent**

- [x] Check Antigravity sign-in with `agy login --status` (exit code 0/1) instead of an ACP handshake, start sign-in with `agy login` (`--no-browser` on headless/SSH hosts), and treat agy older than 1.5.28 as outdated in CLI setup — It makes the leg auth watchdog cheaper and more reliable, and 1.5.28 also stops `agy acp` from auto-resuming unrelated sessions that can race Iris's `session/resume`. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28 (synced to BUILD_PLAN)

## 2026-12-11

**News and updates**

- Gradle [9.9.4](https://docs.gradle.org/9.9.4/release-notes.html) and [8.14.9](https://docs.gradle.org/8.14.9/release-notes.html) (Dec 10) fix a **Critical (9.3)** code-injection bug in Kotlin DSL plugin accessors and a High (8.9) bug where the repository content filter includeModule matched module names as regular expressions, so a filter could let in modules it was meant to exclude. Both also bump bundled Apache Commons Codec, Apache MINA SSHD (4 CVEs) and dd-plist. This repo's wrapper is on 8.14.8 (apps/phone/android), 9.9.3 (examples/android); the target is 8.14.9 for apps/phone/android and 9.9.4 for examples/android.
- MCP reference servers [v2.8.0](https://github.com/modelcontextprotocol/servers/releases/tag/v2.8.0) (Dec 11) fix GHSA-hv7x-73r7-c6pf in mcp-server-fetch (a gzip/deflate response that decodes to almost nothing could be read without bound) and finish two v2.7.0 fixes (one 60-second deadline, memory cap on every OS and a 4-page concurrency cap for page simplification, plus a server-filesystem fix). Iris's .cursor/mcp-allowlist.json pins server-filesystem 2.4.2 and mcp-server-fetch 2026.12.5; safe versions are mcp-server-fetch / mcp-server-git 2026.12.11 and @modelcontextprotocol/server-filesystem 2.4.3. MCP Inspector [2.19.0](https://github.com/modelcontextprotocol/inspector/releases/tag/2.19.0) / 1.0.9 fix four more advisories (app views calling hidden tools, cross-origin EMA credentials, unbounded XML pretty-printing, token revocation), and Inspector v1 reaches end of life on 2027-01-01.
- Antigravity CLI [1.5.29](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29) (Dec 11) now writes mcp_config.json with owner-only 0600 permissions to protect stored MCP secrets, cuts the per-file attachment limit in --remote-agent cloud conversations from 20 MB to 8 MiB (oversized files now fail up front), adds f:/-f: file filters to /diff search and renders local HTML artifact widgets inline. Nothing in Iris's ACP leg needs to change; news only.
- Better Stack covered [Orca Bots](https://www.youtube.com/watch?v=KIgVuvexq6Q) (Dec 11), a free, open-source take on always-on AI bots that run on your own machine on an existing Claude Code or Codex plan; you mention one in Slack or put it on a schedule and it comes back with a pull request ([orca.dev/bots](https://orca.dev/bots)). Worth a look for Iris's repo bots and schedule picker as a comparison point.
- Antigravity CLI [1.5.29](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29) (11 December 2026) writes `mcp_config.json` as owner-only `0600` instead of `0644`, blocks external `file://` and remote `$ref` loads in `--json-schema`, and stops Remote Control from signing in, signing out, or switching plans so a remote session cannot lock the host out. The remote-agent inline attachment cap drops from 20 MB to 8 MiB. The `0600` change is inside the CLI; the phone side needs the Remote Control and attachment limits.
- Claude Code [2.1.345](https://code.claude.com/docs/en/changelog) (10 December 2026) cancels the other actions planned in the same reply after it asks a question, and it decides again once you answer. It also fixes `npm install` on Node.js 18 and 20, which was resolving a June build. These repos pin Node 22 or newer, so that install bug does not apply here.
- Codex CLI [0.176.0](https://github.com/openai/codex/releases/tag/rust-v0.176.0) (10 December 2026) sends approval requests to the user by default. [0.177.0](https://github.com/openai/codex/releases/tag/rust-v0.177.0) (11 December 2026) keeps live output when you switch conversations. [0.177.1](https://github.com/openai/codex/releases/tag/rust-v0.177.1) was published later the same morning and its release page has no feature notes, only a compare link. Tag order is uneven: 0.176.1 was published after 0.177.0.

**Tasks for the planning agent**
- [x] Bump the Gradle wrapper 8.14.8 (apps/phone/android), 9.9.3 (examples/android) → 8.14.9 for apps/phone/android and 9.9.4 for examples/android and commit the regenerated wrapper jar and distributionSha256Sum (Critical Kotlin DSL plugin-accessor code injection, High includeModule regex filter) — It closes a Critical build-time code-injection hole and a dependency-filter bypass in every Gradle build of this repo. Label: [AGENT][LOCAL] · Priority: P1 · https://docs.gradle.org/9.9.4/release-notes.html (synced to BUILD_PLAN)
- [x] Raise .cursor/mcp-allowlist.json pins to mcp-server-fetch 2026.12.11 and @modelcontextprotocol/server-filesystem 2.4.3 (mcp-server-git 2026.12.11 if listed) — The current fetch and filesystem pins predate the v2.8.0 security fixes. Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/modelcontextprotocol/servers/releases/tag/v2.8.0 (synced to BUILD_PLAN)
- [x] On Antigravity CLI 1.5.29 or newer, do not send sign-in, sign-out, or plan changes over Remote Control, and reject remote-agent inline attachments above 8 MiB before upload. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29 (done as #86)
- [x] When Claude Code 2.1.345 or newer asks a question, drop the other actions it planned in that same reply until it decides again with the answer. — Label: [AGENT][LOCAL] · Priority: P2 · https://code.claude.com/docs/en/changelog (done as #87)
- [x] Treat Codex 0.176.0 and newer as sending approval requests to the user by default, and keep the live reply when the phone switches Codex threads (0.177.0). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/openai/codex/releases/tag/rust-v0.176.0 (done as #88)

## 2026-12-12

**News and updates**

- Vite [CVE-2026-140097](https://www.cve.org/CVERecord?id=CVE-2026-140097) ([GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7)) was added to the CISA known-exploited list on 11 December 2026. A dev server that is exposed with `--host` or `server.host` can be made to read local files and run code. Production builds that are not that dev server are outside the advisory. The fix shipped earlier: 6.4.6 on 9 November, and 7.3.8, 8.1.7, 8.2.5, and 8.3.7 on the other lines. The CVE record is dated 30 November. 8.4.x is not in the affected ranges. This repo's root lock is already vite 6.4.6, and examples/web declares ^8.4.0, which is outside the affected ranges. No bump.
- Antigravity CLI [1.5.30](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.30) (12 December 2026) no longer treats a saved prefix allow rule as approval when a shell command sets `PATH`, `HOME`, `LD_*`, `DYLD_*`, `NODE_OPTIONS`, `PYTHONPATH`, `GIT_CONFIG*`, or `GIT_SSH_COMMAND`. The opt-in context-window indicator is now a rounded percentage, not a raw token count. Browser launch rejects non-http(s) URLs, embedded credentials, and unencoded shell characters. Local MCP servers in first-party plugins can fall back to the CLI's bundled Python when no usable interpreter is on `PATH`.
- Claude Code [2.1.346](https://github.com/anthropics/claude-code/releases/tag/v2.1.346) (11 December 2026, 19:54 UTC; 12 December in Japan) makes `claude -p` exit 1, not 0, when a skill or custom command cannot build its prompt. Background MCP tool results over 50,000 characters are written to a file instead of returned inline. On Linux the sandbox starts the system `bwrap` and `socat` even when others come first on `PATH`. `claude mcp get` redacts secret header values.
- Codex CLI [0.177.3](https://github.com/openai/codex/releases/tag/rust-v0.177.3) (11 December 2026) makes GPT-6.3 Astra the default model in the bundled catalog, including on Amazon Bedrock and Google Vertex. 0.177.2, published the same day, has no feature notes. 0.178 remains a pre-release.
- pnpm [12.29.0](https://github.com/pnpm/pnpm/releases/tag/v12.29.0) (10 December 2026) is the current 12.x after 12.28.0. It keeps the RUSTSEC-2026-0650 fix and fails an install whose lockfile integrity field is empty, instead of crashing. This repo's packageManager is already pnpm@12.28.0.

**Tasks for the planning agent**

- [x] On Antigravity CLI 1.5.30 or newer, do not treat a saved prefix allow rule as approval for a shell command that sets PATH, HOME, LD_*, DYLD_*, NODE_OPTIONS, PYTHONPATH, GIT_CONFIG*, or GIT_SSH_COMMAND, and read the context-window indicator as a percentage. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.30
  Outcome: Done, no code change. Iris answers every ACP permission request through its own approval ladder and never reads a saved prefix rule, and `execute` asks at Auto and Ask (`approval-ladder.test.ts`). The context share is already a percentage of the window, computed from the ACP `usage_update` (`cli-leg-context.test.ts`).
- [x] On Claude Code 2.1.346 or newer, treat a claude -p exit of 1 as a failed skill prompt, and read a background MCP result over 50,000 characters from the file path instead of inline text. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/anthropics/claude-code/releases/tag/v2.1.346
  Outcome: Done. `markExitOneFailure` turns a submitted result into `error:exit-1` when `claude -p` exits 1 (`cli-runtime-exit.test.ts`). A saved MCP result is read from `~/.claude` when the notice names it (`persisted-result.test.ts`). The notice wording is from the release note, not a captured sample, so check it on a live run.
- [x] Treat Codex 0.177.3 or newer as defaulting the bundled catalog to GPT-6.3 Astra, including on Bedrock and Vertex. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/openai/codex/releases/tag/rust-v0.177.3
  Outcome: Done, test only. Iris sends no model unless the person picks one, so the CLI default applies (GPT-6.3 Astra on 0.177.3 and later, Bedrock and Vertex included). Pinned in `cli-leg-specs.test.ts`.
- [x] Move packageManager from pnpm 12.28.0 to 12.29.0. 12.29.0 keeps the RUSTSEC-2026-0650 fix and rejects an empty integrity field. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v12.29.0
  Outcome: Done. `package.json` and the `ci.yml` pnpm pin are 12.29.0, and `pnpm-lock.yaml` was regenerated with pnpm 12.29.0 (only the `@pnpm/exe.*` integrity hashes changed).

## 2026-12-13

**News and updates**

- LiteLLM [v1.113.3](https://docs.litellm.ai/release_notes) (12 December 2026) replaces `orjson` with `meteorjson` in the proxy extra and imports `meteorjson` at startup, so a plain `pip install litellm==1.113.3` without `[proxy]` fails at startup with `ModuleNotFoundError: No module named 'meteorjson'` (install must use `'litellm[proxy]==1.113.3'`). It also fixes a spend-tracking bug present since `v1.111.0` (affecting Iris's `LITELLM_MIN_VERSION = "1.112.2"` floor in `packages/pool/src/litellm.ts`) where key/team/user spend metrics fall behind during delivery retry backlogs, and speeds up MCP `tools/list` by up to ~1 s. Separately, [CVE-2026-145672](https://nvd.nist.gov/vuln/detail/CVE-2026-145672) (CVSS 10.0, arbitrary file read of `LITELLM_MASTER_KEY`) affects Enterprise-licensed LiteLLM proxies below `1.106.5` only, so Iris's open-source local pool at `1.112.2+` is outside that range.
- `uv` [0.13.15](https://github.com/astral-sh/uv/releases/tag/0.13.15) (12 December 2026) scopes `--allow-insecure-host` strictly to the named host during `uv publish` and attestation signing, and revalidates cached downloads with weak ETags; [0.13.14](https://github.com/astral-sh/uv/releases/tag/0.13.14) (10 December 2026) rejects tar members that are hard links to files or directory lookalikes during archive extraction. `.github/workflows/ci.yml` still pins `astral-sh/setup-uv@v7` to `0.13.10`.
- MCP ecosystem supply-chain & host advisories (10–12 December 2026): PyPI package `zotero-mcp-server` versions `0.18.1` and `0.18.2` were compromised via a hijacked maintainer workflow (`MAL-2026-21771`) with valid PyPI provenance, dropping macOS AppleScript and Windows implants on startup ([StepSecurity](https://www.stepsecurity.io/blog/) · [Endor Labs](https://www.endorlabs.com/)). Separately, LM Studio disclosed [CVE-2026-133995](https://nvd.nist.gov/vuln/detail/CVE-2026-133995) (CVSS 9.8, RCE via unvalidated MCP tool schemas, fixed in LM Studio `0.4.16`). Iris maintains `.cursor/mcp-allowlist.json` (`banned` list) and references LM Studio in `docs/LOCAL_MODELS.md`.
- RustSec published `serde_json` advisories ([RUSTSEC-2026-0649 / 0650 / 0659](https://rustsec.org/advisories/), 7–8 December 2026) covering untrusted-input stack overflow and deserialization edge cases. The Tauri desktop shell (`apps/desktop/src-tauri/Cargo.toml`) depends on `serde_json = "1"`; audit `apps/desktop/src-tauri/Cargo.lock` and bump if a patched release applies.
- Claude Code release notes warn that Claude Desktop stops accepting legacy config keys (such as `chatTabEnabled`) on 17 December 2026 ([changelog](https://github.com/anthropics/claude-code/releases)). News only for Iris's CLI leg.

**Tasks for the planning agent**

- [x] Audit `apps/desktop/src-tauri/Cargo.lock` against `RUSTSEC-2026-0649` / `0650` / `0659` (`serde_json`) and update the lockfile to a patched `serde_json` release if affected. — Label: [AGENT][LOCAL] · Priority: P1 · https://rustsec.org/advisories/ (done 2026-12-14: serde_json 1.0.154 → 1.0.157 via cargo update; patched for RUSTSEC-2026-0649)
- [x] Ensure LiteLLM install/upgrade hints and packaging scripts use `litellm[proxy]` (not bare `litellm`) for `>=1.113.3` so startup does not fail on missing `meteorjson`, and evaluate raising `LITELLM_MIN_VERSION` from `1.112.2` to `1.113.3` for the spend-backlog fix. — Label: [AGENT][LOCAL] · Priority: P2 · https://docs.litellm.ai/release_notes (done 2026-12-14: floor raised to 1.113.3 everywhere; all install hints already use `litellm[proxy]`)
- [x] Bump the `astral-sh/setup-uv` pin in `.github/workflows/ci.yml` from `0.13.10` to `0.13.15` for tar hard-link extraction hardening (0.13.14) and scoped `--allow-insecure-host` (0.13.15). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/astral-sh/uv/releases/tag/0.13.15 (done 2026-12-14: all three setup-uv pins now 0.13.15)
- [x] Add `zotero-mcp-server` (`0.18.1`/`0.18.2`, `MAL-2026-21771`) to the MCP denylist guidance and document `LM Studio >= 0.4.16` in `docs/LOCAL_MODELS.md` for `CVE-2026-133995` (CVSS 9.8 MCP schema RCE). — Label: [AGENT][LOCAL] · Priority: P2 · https://nvd.nist.gov/vuln/detail/CVE-2026-133995 (done 2026-12-14: banned list + check_repo enforcement + MCP_RECIPES + LOCAL_MODELS)
## 2026-12-14

**News and updates**

- pnpm 13 Alpha 0 ([release](https://github.com/pnpm/pnpm/releases/tag/v13.0.0-alpha.0), 11 December 2026) introduces the global virtual store and `v13` lockfile format by default, with peer dependencies sourced only from the declaring project. Breaking change for monorepos; requires `packageManager` bump and lockfile migration. Iris is on pnpm 12.29.0.
- LiteLLM [v1.113.4](https://github.com/BerriAI/litellm/releases/tag/v1.113.4) / [v1.112.6](https://github.com/BerriAI/litellm/releases/tag/v1.112.6) (13 December 2026) changes spend ledger delivery to run on a separate thread and updates cost tracking for OpenRouter/Bedrock. Iris's floor is `1.113.3`; no breaking change but worth tracking for cost-accuracy improvements.
- Tauri [v2.13.1](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.1) (12 December 2026) fixes MSI installer registry writes and seals `IsMenuItem`. MSRV raised to 1.92; `gtk > glib` chain updated from 2.13.0. Iris desktop shell pins `tauri = "2"`.
- Obsidian 1.16 ([desktop](https://obsidian.md/changelog/2026-12-09-desktop-v1.16.1/) · [mobile](https://obsidian.md/changelog/2026-12-09-mobile-v1.16.1/), 9 December 2026) ships a native mobile interface with Markdown Gamepad input, date/time picker with format settings, tag renaming, searchable Quick Switcher file menus, and faster startup. Strong UX patterns for any local-first note or knowledge-base features.
- Google Messages for Web is testing a redesigned UI with RCS group controls (remove members, rename groups up to 100 chars), @mentions, and emoji shortcuts ([Android Authority](https://www.androidauthority.com/google-messages-web-new-ui-rcs-group-controls-3742511/)). Relevant for `Google-Messages-For-Desktop` and `TakeIn-SMS` repos.
- Thunderbird 162.0 ([release notes](https://www.thunderbird.net/en-US/thunderbird/162.0/releasenotes/), 8 December 2026) adds Microsoft Graph account support and delegated shared mailboxes. The team is designing a new Android calendar experience for 2027 ([Thunderbird Blog](https://blog.thunderbird.net/2026/12/user-feedback-on-the-new-thunderbird-desktop-settings-prototype/)). Relevant for `prism-mail`.
- Android 18 Beta 1 ([release notes](https://developer.android.com/about/versions/18/release-notes), 3 December 2026) expands lock-screen app shortcuts beyond two slots, adds a unified lock-screen wallpaper editor, and begins AV2 codec groundwork. Camera1 API turndown enforced for `targetSdkVersion 38+`. Relevant for `QRaft`, `Lineage Lens`, and `Screen Wakelock Detector`.

**Tasks for the planning agent**

- [x] Evaluate pnpm 13 Alpha migration path: test `pnpm install` with `--package-manager pnpm@13.0.0-alpha.0` on a worktree, measure lockfile diff, and document breaking changes for the monorepo. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v13.0.0-alpha.0 (tracked in BUILD_PLAN News Bot to-dos)
- [x] Raise LiteLLM floor from 1.113.3 to 1.113.4 if spend-ledger thread fix improves Iris's cost-tracking accuracy under retry backlogs. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/BerriAI/litellm/releases/tag/v1.113.4 (done as #92)
- [x] Pin Tauri to `2.13.1` in `apps/desktop/src-tauri/Cargo.toml` and rebuild to pick up the MSI registry fix and glib chain update. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.1 (done as #78, 2026-12-20)
- [x] Study Obsidian 1.16's Markdown Gamepad and native mobile UX patterns for potential Iris knowledge-base or agent-note features. — Label: [HUMAN] · Priority: P3 · https://obsidian.md/changelog/ (removed from Iris BUILD_PLAN — not Iris scope)
- [x] Track Google Messages Web RCS group controls and @mentions for parity planning in `Google-Messages-For-Desktop`. — Label: [AGENT][LOCAL] · Priority: P3 · https://www.androidauthority.com/google-messages-web-new-ui-rcs-group-controls-3742511/ (removed from Iris BUILD_PLAN — handled on own repo)
- [x] Evaluate Thunderbird 162's Microsoft Graph / delegated mailbox support for `prism-mail` enterprise connector planning. — Label: [HUMAN] · Priority: P3 · https://www.thunderbird.net/en-US/thunderbird/162.0/releasenotes/ (removed from Iris BUILD_PLAN — handled on own repo)
- [x] Plan Android 18 lock-screen shortcut expansion and Camera1 turndown impact for `QRaft` and `Lineage Lens`. — Label: [AGENT][LOCAL] · Priority: P3 · https://developer.android.com/about/versions/18/release-notes (removed from Iris BUILD_PLAN — handled on own repos)

## 2026-12-15

**Security & stack updates**

- **P1 (carry-over, released 9 Dec — just outside the 3-day window):** Node.js security release fixes 17 CVEs, including CVE-2026-143941 (HTTP/2 use-after-free; one reset frame can crash `respondWithFD()` servers). Upgrade to **26.15.0 / 24.24.0 / 22.24.0** ([advisory](https://nodejs.org/blog/vulnerability/december-2026-security-releases)).

**Tasks for the planning agent**

- [x] Upgrade Node.js runtime and CI images to 26.15.0 / 24.24.0 / 22.24.0 (Dec 9 security release, incl. CVE-2026-143941 HTTP/2 UAF) — Label: [AGENT][LOCAL] · Priority: P1 · https://nodejs.org/blog/vulnerability/december-2026-security-releases (done: Node CI pin 24.24.0)

## 2026-12-16

**Security & stack updates**

- Sweep window 13–16 Dec: no new CVEs or advisories found for the repo's declared stack beyond items already tracked (Node.js 26.15.0 / 24.24.0 / 22.24.0 from Dec 9; Gradle 9.9.4 / Kotlin DSL accessor advisory GRADLE-2026-0014; Vite CVE-2026-140097 patch lines).
- Tauri 2.13.1 (Dec 12) is a Windows release-build fix. Relevant only to repos using Tauri; see below.

**Product, competitor & hardware inspiration**

- No new competitor items this window that were verified by search. Undated Start11 / Fences updates were not added.

**Tasks for the planning agent**

- No new actionable items from this sweep beyond the carry-over rows already in BUILD_PLAN.

## 2026-12-20

**Security & stack updates**

- Node.js [26.15.1](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability) (17 December 2026) fixes critical CVE-2026-143945, a V8 JSON.parse memory bug on Node 26 only. Node 22 and 24 are not affected. This repo's CI pins Node 22.24.0 and 24.24.0. engines allows Node 22 or newer, so a host started with Node 26 would be affected.
- Antigravity CLI [1.6.0](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.6.0) (17 December 2026) adds Agent View, a shared local `agy server`, and a local `--hub` web UI on port 4400. Headless `-p` sessions are hidden from Remote Control lists until someone resumes them. Remote Control hosts re-register after sleep so a phone can reconnect. [1.6.1](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.6.1) (18 December) stops prefixing `read_file` output with line numbers, makes `agy acp` `session/load` and `session/resume` use a new `cwd`, and blocks Remote Control from opening localhost links on the viewing device. It also widens the exact-command approval rule to more environment variables, including `PYTHONUSERBASE` and `JVM_FLAGS`.
- Claude Code [2.1.353](https://github.com/anthropics/claude-code/releases/tag/v2.1.353) (18 December 2026) makes skills from MCP servers generally available. `claude -p --output-format json` can now include `earlier_results`, the answers of earlier turns, when background work starts another turn.
- Codex CLI [0.179.0](https://github.com/openai/codex/releases/tag/rust-v0.179.0) (17 December 2026) requires a separate approval when a sandboxed command is retried without the sandbox, and keeps read-only sandbox limits when a directory is reached through a symlink. 0.180 is still a pre-release.
- Android 18 Beta 2 ([release notes](https://developer.android.com/about/versions/18/release-notes), 17 December 2026, build DP21.261204.009, API 38, security patch 2026-12-05) is a bug-fix beta. It fixes a Pixel Launcher crash when moving a newly installed icon, notification-shade reply truncation while media controls are showing, a lock-screen crash, and app-bubble taps that froze the device. The behavior changes to watch are still the Beta 1 items from 3 December: soft memory limits for background services, a lock-free MessageQueue, and implicit URI grants that stop being added automatically once an app targets API 38. The notes page was updated 18 December and still says Beta 1 in the body text; the table at the top is the Beta 2 release.

**Tasks for the planning agent**

- [x] If the Iris host is running Node 26, upgrade that runtime to 26.15.1 for CVE-2026-143945. CI pins 22.24.0 and 24.24.0 are not affected. — Label: [HUMAN] · Priority: P2 · https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability
- [x] On Antigravity CLI 1.6.1 or newer, do not expect line-number prefixes in read_file output, pass the new cwd on ACP session load or resume, hide headless print sessions from the phone conversation list until they are resumed, and do not offer localhost links over Remote Control. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.6.1
- [x] On Claude Code 2.1.353 or newer, read earlier_results from claude -p JSON output when background work starts another turn, instead of treating the latest object as the only answer. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/anthropics/claude-code/releases/tag/v2.1.353
- [x] On Codex 0.179.0 or newer, ask for a fresh approval when a sandboxed command is retried outside the sandbox, and do not treat a symlink path as a way around a read-only sandbox. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/openai/codex/releases/tag/rust-v0.179.0
- [ ] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. — Label: [AGENT][LOCAL] · Priority: P2 · https://developer.android.com/about/versions/18/release-notes — Blocked 2027-01-01: the only connected device runs Android 13 (API 33), and the test phone is not connected. Needs an Android 18 Beta 2 device.


## 2026-12-21

**Security & stack updates**
- GitHub Actions advisory [GHSA-r4rr-x8p7-qv2x](https://github.com/github/codeql-action/security/advisories/GHSA-r4rr-x8p7-qv2x) (14 December 2026, High): vulnerable `github/codeql-action` releases expose registry and external-repository tokens through later job steps, debug artifacts, and the Actions cache. Affected `>= 4.0.0 < 4.39.7` and `< 3.39.7`; patched `4.39.7` / `3.39.7`. This repo pins `github/codeql-action@v4` (`.github/workflows/codeql.yml`); floating `@v4` picks up 4.39.7 but pinning `@v4.39.7` (or a SHA) is deterministic.

**Tasks for the planning agent**
- [x] Pin `github/codeql-action` `@v4` → `@v4.39.7` across `.github/workflows/` to close GHSA-r4rr-x8p7-qv2x (High). — Label: [AGENT][LOCAL] · Priority: P1 · https://github.com/github/codeql-action/security/advisories/GHSA-r4rr-x8p7-qv2x

## 2026-12-22

**Security & stack updates**
- pnpm [12.30.1](https://github.com/pnpm/pnpm/releases/tag/v12.30.1) (17 December 2026) is the current 12.x patch after 12.29.0. It installs Git dependencies from repositories that use the SHA-256 object format and bundles `enhanced-resolve` 5.27.3 for faster symlink resolution. No new advisory on the 12.x line; this repo's `packageManager` is `pnpm@12.29.0`, so this is a routine patch bump. The tracked pnpm 13 alpha migration row is unaffected.

**Tasks for the planning agent**
- [x] Optional: bump `packageManager` and the `ci.yml` pnpm pin from pnpm 12.29.0 → 12.30.1 (patch; SHA-256-format Git deps + faster symlink resolution, no advisory). — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v12.30.1
  Outcome: Done 2026-12-22. `packageManager` and the `ci.yml` pin are 12.30.1, and `pnpm-lock.yaml` was regenerated with pnpm 12.30.1. Gate results are in COMPLETED_TASKS.md under News Bot to-dos (2026-12-22).

## 2026-12-23

**Security & stack updates**
- pnpm [GHSA-288g-9q44-phgg](https://github.com/advisories/GHSA-288g-9q44-phgg) (high, CVSS 7.4, 22 December 2026): environment secrets can be exfiltrated through env-placeholder expansion in the `userAgent` setting read from an untrusted `pnpm-workspace.yaml`. Affects `>= 10.7.0 < 10.34.10` and `>= 11.0.0 < 11.28.0`; fixed in `10.34.10`, `11.28.0`, and `12.7.0`. **Clearance:** this repo runs `packageManager: pnpm@12.30.1`, which is above the `12.7.0` fix line. No action needed.
- Tauri [v2.14.0](https://v2.tauri.app/release/tauri-runtime-wry/) (12 December 2026) is breaking for `tauri-runtime-wry`. The Wry runtime now dispatches webview, application, and event-loop-target operations through main-thread closures, removing the public `WebviewMessage`, `ApplicationMessage`, and `EventLoopWindowTargetMessage` enums plus the `Message::Webview` / `Message::Application` / `Message::EventLoopWindowTarget` variants, and adding `Message::TaskWithEventLoop`. This repo pins `tauri = "2.13.1"` and `tauri-build = "2.8.1"` in `apps/desktop/src-tauri/Cargo.toml`.
- Gradle 9.9.5 is not released. Only a `gradle-9.9.5-20261223060207` snapshot exists and the 9.9.5 pull requests are still queued, so the released target on that line remains 9.9.4 (10 December 2026).
- `@vitejs/plugin-legacy` [GHSA-5wmx-27c](https://github.com/vitejs/vite/security/advisories/) (moderate, CVSS 6.1, fixed in `8.2.7`): DOM clobbering of the injected loader enables XSS or blocks app load. **Clearance:** no `@vitejs/plugin-legacy` usage anywhere in this repo.

**Product, competitor & hardware inspiration**
- None verified new this window. Android 18 Beta 2 and the Obsidian 1.16.2 items were already logged on 2026-12-22.

**Tasks for the planning agent**
- [x] Audit `apps/desktop/src-tauri` for pattern matches on `WebviewMessage`, `ApplicationMessage`, `EventLoopWindowTargetMessage`, and the removed `Message::*` variants before taking Tauri `2.14.x`; then plan the `2.13.1` to `2.14.x` bump. Label: [AGENT][LOCAL] Priority: P2 https://v2.tauri.app/release/tauri-runtime-wry/ (done 2026-12-23: plan in docs/specs/tauri-2-14-bump-plan.md; the bump stays open in BUILD_PLAN.md)

### 2026-12-23 (second run)

**Security & stack updates**

- GitHub Actions advisory [GHSA-r4rr-x8p7-qv2x](https://github.com/github/codeql-action/security/advisories/GHSA-r4rr-x8p7-qv2x) (14 December 2026, High): vulnerable `github/codeql-action` releases (< 3.39.7 / < 4.39.7) can leak `registries` and `external-repository-token` credentials into later job steps, debug artifacts, and the Actions cache (restorable by fork PRs). Fixed in `4.39.7` / `3.39.7` with CodeQL CLI `2.27.7`. Floating `@v3`/`@v4` tags resolve to the patched release, but SHA pinning is deterministic. Related: the [Miasma campaign](https://thehackernews.com/2026/12/attackers-run-malicious-code-in-gemini.html) (21 December 2026) ran attacker code in unmerged fork PRs of Gemini CLI, tRPC, and others via `pull_request_target` builds and exfiltrated secrets as public workflow artifacts — treat CI-readable secrets as potentially exposed and audit `pull_request_target` usage.
- Node.js [26.15.1](https://nodejs.org/en/blog/release) LTS (17 December 2026) fixes the critical V8 `JSON.parse` corruption CVE-2026-143945 affecting all Node 26 releases through 26.15.0; Node 22 and 24 lines are not affected.

**Product, competitor & hardware inspiration**

- Obsidian [1.16.2 desktop + mobile](https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/) (22 December 2026): searchable file menus, command pinning with hotkey jump, and one-tap Android widgets for quick note capture — a clean pattern for any note- or list-heavy app.

**Tasks for the planning agent**

- [x] Pin `github/codeql-action` to a specific patched release (`@4.39.7` / `@3.39.7` or a commit SHA) instead of a floating tag, closing GHSA-r4rr-x8p7-qv2x deterministically. Label: [AGENT][LOCAL] · Priority: P1 · https://github.com/github/codeql-action/security/advisories/GHSA-r4rr-x8p7-qv2x — Done 2026-12-21 in commit 82faba5; this run logged it again.
- [x] Audit CI workflows for `pull_request_target` jobs that run unmerged fork-PR code (Miasma pattern); convert to `pull_request` + approval gates where found, and rotate any CI-readable secrets as a precaution. Label: [AGENT][LOCAL] · Priority: P1 · https://thehackernews.com/2026/12/attackers-run-malicious-code-in-gemini.html — Done 2026-12-25 (BUILD_PLAN #163): no tracked file in this repo uses `pull_request_target`, `workflow_run` or `issue_comment` (`git grep` over `.github`), so there was nothing to convert; no secret rotation was triggered, because no fork-PR code has a route to repository secrets here.

## 2026-12-28

**Security & stack updates**

- None new in the 25–28 December window. The GitHub advisory database has no entries published since 23 December for the npm, pip, Maven, RubyGems, Actions, Go, and Rust ecosystems. The Node.js coordinated security releases (9 December) are older than the window.
- LiteLLM `v1.115.1` / `v1.114.3` (25 December 2026) and `v1.108.34` LTS (22 December 2026) fix multi-step Claude tool-call `400 Invalid signature in thinking block` errors on Anthropic/Bedrock, restore `/ui` on `pip` installs (broken since `1.114.0`), and incorporate BerriAI's mid-December critical proxy security patches ([LiteLLM releases](https://github.com/BerriAI/litellm/releases)). `packages/pool/src/litellm.ts` still sets `LITELLM_MIN_VERSION = "1.113.4"` (and accepts `1.108.25` LTS).
- MCP reference servers `v2.9.0`: `@modelcontextprotocol/server-filesystem` `2.5.0` fixes [GHSA-rppc-7pwm-qf4p](https://github.com/advisories/GHSA-rppc-7pwm-qf4p) (quadratic `O(n^2)` CPU stall on long-line files in `read_text_file` `head`/`tail`), and `mcp-server-git` `2026.12.18` hardens `ext::` remote credential redaction. `.cursor/mcp-allowlist.json` still pins `2.4.3` and `2026.12.11`.
- `affaan-m/ECC` (`Adapted` in `docs/INSPIRATION.md`): [CVE-2026-160584](https://nvd.nist.gov/vuln/detail/CVE-2026-160584) (High, CVSS ~7.7, disclosed 26–27 December 2026) is an OS command injection in `scripts/hooks/mcp-health-check.js` (`>=1.10.0 <2.2.2`, fixed in `2.2.2`) where unsanitized MCP server names were interpolated into `ECC_MCP_RECONNECT_COMMAND` and passed to a shell. Audit any ECC-adapted hooks or MCP health/reconnect paths in Iris to verify zero shell interpolation.
- pnpm [v12.31.0](https://github.com/pnpm/pnpm/releases/tag/v12.31.0) (24–25 December 2026) adds `pnpm permissions check` (fails CI on unapproved dependency permission requests), lockfile-only `pnpm fetch --filter`, and `patchedDependencies.unused = prune`. `package.json` currently pins `pnpm@12.30.1`.

**Product, competitor & hardware inspiration**

- [llmfit v1.1.28](https://github.com/AlexsJones/llmfit/releases/tag/v1.1.28) (27 December 2026, Adapted): enforces a CUDA compute-capability floor for vLLM (#1461), counts identical AMD and Intel cards correctly on Windows (#1510), sizes AMD integrated GPUs from GTT on Linux (#1472), and adds IQ4_XS and IQ3_M rungs with CPU-speed handling (#1467). Directly relevant to `local-fit.ts`.
- [vLLM v0.36.0](https://github.com/vllm-project/vllm/releases/tag/v0.36.0) (25 December 2026, Watch): the Rust frontend now serves Anthropic `/v1/messages` and `/v1/messages/render` with `tool_addition`, plus native FP8-KV attention on Hopper via FlashAttention 4 and Qwen4 MoE support. A possible local-leg target for Anthropic-shaped traffic.
- [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent/releases) (`v1.1.1` / 27 December 2026 rollup, Adapted) shipped faster voice chat and mobile gateway sign-in fixes; [CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot) (`0.96.9`, 27 December 2026, Adapted) tightened error logging to strip parameter values from failed database queries.
- [anomalyco/opencode](https://github.com/anomalyco/opencode/releases) (`opencode-native 0.1.0-preview.10`, 26 December 2026, Watch): Rust native client sharing OpenCode's server/sessions (`opencode 2.6.7`), `~/` global plugin path expansion, and byte-exact `opencode api` stdout streaming.

**Tasks for the planning agent**

- [x] Adapt llmfit v1.1.28 fit fixes (vLLM compute-capability floor, Windows multi-GPU count) into `local-fit.ts`, with tests. Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/AlexsJones/llmfit/releases/tag/v1.1.28 — Done 2026-12-28.
- [x] Evaluate vLLM v0.36.0's Anthropic `/v1/messages` endpoint as a local-leg target. Label: [HUMAN] · Priority: P3 · https://github.com/vllm-project/vllm/releases/tag/v0.36.0 — Decided 2026-12-28 (Option 1): defer `vLLM` and keep `llama.cpp` primary on RTX 4090.
- [x] Raise `LITELLM_MIN_VERSION` in `packages/pool/src/litellm.ts` (and mirrored MSI/deb/setup scripts) from `1.113.4` to `1.115.1` (and LTS floor from `1.108.25` to `1.108.34`) to cover mid-December proxy security advisories, Claude thinking-block tool-call 400 fixes, and `/ui` pip-install 404 fix. Label: [AGENT][LOCAL] · Priority: P1 · https://github.com/BerriAI/litellm/releases — Done 2026-12-28.
- [x] Bump `.cursor/mcp-allowlist.json` `optional_min_pins` from `server-filesystem` `2.4.3` → `2.5.0` (`GHSA-rppc-7pwm-qf4p` quadratic CPU stall) and `mcp-server-git` `2026.12.11` → `2026.12.18` (`ext::` remote credential redaction). Label: [AGENT][LOCAL] · Priority: P1 · https://github.com/advisories/GHSA-rppc-7pwm-qf4p — Done 2026-12-28.
- [x] Audit ECC-adapted hooks and MCP reconnect/health-check paths in Iris against `CVE-2026-160584` (`affaan-m/ECC` < `2.2.2` OS command injection via unsanitized MCP server names in shell commands) and confirm zero shell interpolation. Label: [AGENT][LOCAL] · Priority: P2 · https://nvd.nist.gov/vuln/detail/CVE-2026-160584 — Done 2026-12-28 (0 shell interpolation matches).
- [x] Bump `packageManager` in `package.json` (and CI pin) from `pnpm@12.30.1` to `pnpm@12.31.0` and evaluate adding `pnpm permissions check` to CI. Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/pnpm/pnpm/releases/tag/v12.31.0 — Done 2026-12-28 (`pnpm permissions check` not present in `pnpm@12.31.0`).
- [x] Review `NousResearch/hermes-agent` `v1.1.1` / Dec 27 rollup voice-chat & mobile-gateway fixes against `voice-live-plugins.ts` and confirm Iris's OpenBot-adapted error logs strip failed-query parameter values. Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/NousResearch/hermes-agent/releases — Done 2026-12-28 (`error-redact.ts` hardened + tested).
- [x] Track `opencode-native 0.1.0-preview.10` (`opencode 2.6.7`) global `~/` plugin path expansion and byte-exact API streaming patterns for Iris's `opencode` CLI leg. Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/anomalyco/opencode/releases — Done 2026-12-28 (`cli-leg-specs.ts` note added).

## 2026-12-29

**Security & stack updates**

- LiteLLM GHSA-6G5V-V6MM-QQFV (critical, CVSS 9.9, proxy virtual-key field abuse, published 18 December 2026): the OX Security advisory lists fixed lines 1.114.1, 1.113.7 and 1.112.9. Iris's `LITELLM_MIN_VERSION` is already `1.115.1`, so no change is needed. Note: a search did not find separate release notes for `1.115.1`, so its fix list is unverified. [advisory](https://www.ox.security/ox-radar/cve/GHSA-6G5V-V6MM-QQFV/)
- pnpm `v12.31.0` conflict: the 2026-12-28 entry above says `pnpm permissions check` is not in `pnpm@12.31.0`. A release-notes mirror for 12.31.0 lists the command, with the PR reference #19144, and an `unused: prune` option. Iris's `package.json` pins `pnpm@12.31.0`, so re-check the official changelog and add the CI check if it is there. [release notes mirror](https://newreleases.io/project/npm/pnpm/release/12.31.0)

**Product, competitor & hardware inspiration**

- No new items. The `Point and Shoot` repo is not cloned locally and a web search found no public repo under that name, so it was not scanned.

**Tasks for the planning agent**

- [x] Re-verify whether `pnpm permissions check` ships in `pnpm@12.31.0` against the official changelog. If it does, add it to CI, and correct the 2026-12-28 note. Label: [AGENT][LOCAL] · Priority: P2 · https://newreleases.io/project/npm/pnpm/release/12.31.0 — Done 2027-01-01 (decision NW-2). The official changelog's 12.31.0 entry lists `pnpm permissions check`, but the installed `pnpm@12.31.0` answers `unrecognized subcommand 'check'` and lists only `permissions approve` and `permissions list`. Not added to CI, so the 2026-12-28 note stands. Re-check when the pin moves.

## 2026-12-30

**Security & stack updates**

- pnpm `v12.31.0` correction to the 2026-12-28 entry: a release-notes mirror confirms `pnpm permissions check` ships in 12.31.0 (fails CI when dependency permission requests await approval, issue #19144) and adds `unused: prune` for `patchedDependencies` and `permissions`. The mirror says the check skips only undated versions, with a warning (#19295). The official pnpm CHANGELOG was not reachable in this run, so the 2026-12-29 re-verify task still applies. [release notes mirror](https://newreleases.io/project/npm/pnpm/release/12.31.0)

**Product, competitor & hardware inspiration**

- None new this run. Iris's Watch and Adapted rows were not re-scanned on 2026-12-30.


## 2026-12-31

**Security & stack updates**

- LiteLLM [v1.116.0](https://github.com/BerriAI/litellm/releases/tag/v1.116.0) (29 December 2026) adds Claude on Google Cloud as a provider (supporting Claude subscription OAuth credentials with account failover), fixes multi-step Claude tool-call `400 Invalid signature in thinking block` regressions, and fixes the spend-log collector sidecar when PgBouncer runs without a DB password.
- RustSec `RUSTSEC-2026-0729` (`tiny_http`), `RUSTSEC-2026-0731` (`libgit2-sys`), and `CVE-2026-162532` (`rustguac`) (29–30 December 2026): audited `Cargo.lock` — **0 matches**, cleared.

**Product, competitor & hardware inspiration**

- `llama.cpp` [b13842](https://github.com/ggml-org/llama.cpp/releases) (30 December 2026, `Dependency` in `docs/INSPIRATION.md`): speculative-decoding server thread-scheduling optimization using a condition-variable loop to cut redundant worker wakeups between generation pauses — relevant to Iris's local `llamacpp` leg latency on RTX 4090.
- Android 12+ hybrid post-quantum TLS 1.3 (`X25519MLKEM768`) rollout announced through January 2027 — aligns directly with Iris's hybrid ML-KEM relay/tunnel roadmap.

**Tasks for the planning agent**

- [x] Evaluate bumping `LITELLM_MIN_VERSION` from `1.115.1` to `1.116.0` (29 December 2026: Claude on Google Cloud provider with failover, thinking-block tool-call fix, PgBouncer passwordless collector fix). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/BerriAI/litellm/releases/tag/v1.116.0 — Done 2027-01-01 (decision NW-1): kept at `1.115.1`. See the 2027-01-01 note for the corrected facts.
- [ ] Benchmark `llama.cpp` `b13842+` speculative-decoding thread-scheduling improvements on Iris's local `llamacpp` leg for lower decode latency and CPU overhead. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/ggml-org/llama.cpp/releases — Not run 2027-01-01. A before-and-after comparison needs the older build as well as `b13842+`, and a model run on the local leg. Open until both are in place.


## 2027-01-01

**Security & stack updates**

- **Anthropic / Sift title & URL telemetry disclosure (31 December 2026 – 1 January 2027):** Anthropic disclosed that Claude web, Claude Desktop, Claude Code on web/Desktop, and Claude Duet unintentionally transmitted chat, project, and artifact titles (which can quote prompt text verbatim) plus pre-filled URLs to third-party fraud vendor Sift from June 2024 to December 2026 ([The Hacker News](https://thehackernews.com/) · [Claude](https://claude.com/)). Claude API requests/responses and Claude Code CLI were confirmed unaffected, but this is a concrete threat-model reminder for Iris never to place secrets or tokens into thread/project/artifact titles or pre-filled web links.
- **LiteLLM `v1.117.0-rc.1` (30 December 2026):** Release candidate preview ahead of 2027 LTS milestones; no change to the open `1.116.0` / `1.113.7` floor rows yet.
- **RustSec `CVE-2026-163734` / `GHSA-2ph8-5cr8-hr33` (`webbrowser` crate, CVSS 8.1 High, fixed in `1.2.2`):** Audited `Cargo.lock` — **0 matches**, cleared. `pnpm` standalone `CVE-2026-130756` (`< 10.34.8`): cleared (`pnpm@12.31.0`).
- **LiteLLM `v1.116.0` checked against its full notes (1 January 2027; decision NW-1: keep `1.115.1`):** The notes add a Claude provider on Google Cloud. Failover is a separate item for Claude subscription OAuth accounts, not for Google Cloud, so the 29 December row was wrong to pair them. The 400 fix for a follow-up after a thinking turn applies when history compression interception shortens the history. Iris's generated LiteLLM config (`packages/pool/src/litellm.ts`) has no such setting. The PgBouncer update (1.26.2) also shipped in `1.114.3` and `1.115.1`, so the current floor already has it. One breaking change: `/v1/messages` now returns the provider's 400 for a thinking block that belongs to another conversation. `packages/pool/src` makes no `/v1/messages` calls. The notes give no release date; the page's last-updated stamp reads 31 December 2026.
- **pnpm `12.31.0` (decision NW-2):** The official changelog lists `pnpm permissions check` under 12.31.0. The installed `pnpm@12.31.0` rejects it (`unrecognized subcommand 'check'`) and offers `permissions approve` and `permissions list`. The command is not in CI. Re-check when the `packageManager` pin moves.

**Tasks for the planning agent**

- [x] Update `docs/THREAT_MODEL.md` to document the Anthropic/Sift metadata boundary (API/CLI unaffected; web/desktop titles and pre-filled URLs exposed) and verify Iris never embeds secrets, tokens, or sensitive prompt excerpts in thread/project/artifact titles or outbound web URLs. — Label: [AGENT][LOCAL] · Priority: P2 · https://claude.com/


## 2027-01-02

**Product, competitor & hardware inspiration (INSPIRATION parity scan, Adapted and Watch rows)**

- [`whichllm` v0.6.12](https://github.com/Andyyyy64/whichllm/releases/tag/v0.6.12) (30 December 2026, `Adapted` · `local-score.ts`): adds ten more model makers, so unknown makers were no longer sized as FP16 and dropped; fixes memory estimates on 16 GB Macs and AMD integrated GPUs.
- [`llmfit` v1.1.28](https://github.com/AlexsJones/llmfit/releases/tag/v1.1.28) (27 December 2026, `Adapted` · `local-fit.ts`): CUDA compute-capability floor for vLLM, Arc B390/B370 treated as integrated GPUs, and GLM-5.x KV cache sized as MLA.
- [`opencode` v2.7.0](https://github.com/sst/opencode/releases/tag/v2.7.0) (29 December 2026, `Watch`): script `fetch()` is gated by `webfetch` and a new `opencode_api` permission.
- [`kilocode` v7.11.5](https://github.com/Kilo-Org/kilocode/releases/tag/v7.11.5) (1 January 2027, `Watch`): one shell policy covers sh, dash and ksh, and blocks input it cannot interpret.
- [`planning-with-files` v3.37.5](https://github.com/OthmanAdi/planning-with-files/releases/tag/v3.37.5) (2 January 2027, `Watch`): failed Write/Edit results are ignored during session catch-up.
- [Graphiti MCP v2.0.0](https://github.com/getzep/graphiti/releases/tag/mcp-v2.0.0) (27 December 2026, `Watch`): every memory call needs an explicit group; the default `main` group is removed.
- Not filed: `ai-memory` v3.8.6 (`Adapted`, `bot-memory.ts`) has checksums only in its release body, so its changes are unverified. `Hermes Agent` v1.1.3 is a roll-up patch; curated notes come with v1.2.0. `OpenSandbox` 1.3.2 and `agent-orchestrator` v0.16.3 have no Iris-relevant change found yet.
- No GitHub release found for `RouteLLM`, `llm-cost-gateway`, `model-router`, `LLM-Manager`, `local-agent-guard`, `agent-guardrails`, `ralph`, `PurpleLlama`, `llm-guard` or `vibetunnel`, so those rows were not checked by release.

**Tasks for the planning agent**

- [x] Compare `whichllm` v0.6.12 (maker list and memory estimates) with `packages/host/src/local-score.ts`. Port any missing maker or sizing rule, with tests. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/Andyyyy64/whichllm/releases/tag/v0.6.12
- [x] Compare `llmfit` v1.1.28 with `packages/host/src/local-fit.ts` (vLLM CUDA floor, Arc iGPU, MLA KV sizing). Port only what Iris lacks, with tests. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/AlexsJones/llmfit/releases/tag/v1.1.28
- [x] Check whether Iris's tool-network approval has a gate equivalent to `opencode` v2.7.0's per-route permissions. Add nothing if it does. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/sst/opencode/releases/tag/v2.7.0
- [x] Compare `kilocode` v7.11.5's shell policy for sh, dash and ksh with `packages/host/src/arg-allowlist.ts`. Add POSIX-variant tests if missing. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/Kilo-Org/kilocode/releases/tag/v7.11.5
- [x] Check whether Iris's session catch-up counts failed tool writes, following `planning-with-files` v3.37.5. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/OthmanAdi/planning-with-files/releases/tag/v3.37.5
- [x] Consider per-bot group scoping for Iris bot memory (`packages/host/src/bot-memory.ts`), following Graphiti MCP v2.0.0. Design input only. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/getzep/graphiti/releases/tag/mcp-v2.0.0
