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
- [ ] When doing the cross-spawn pnpm override, try adding `tar` >=8.0.2 to the same overrides and confirm `npx cap sync` / `cap copy` for apps/phone still work (tar 8 is ESM-only and needs Node 22) — @capacitor/cli still asks for tar ^7, and 7.x has no fix for most of the Dec 2 advisories. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/isaacs/node-tar/security/advisories

## 2026-12-03

**News and updates**

- Antigravity CLI [1.5.23](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.23) (Dec 3) adds the standard ACP `session/fork` method to `agy acp` (advertised as `sessionCapabilities.fork` in `initialize`), which branches an existing conversation into a new session that is ready for prompts without replaying the inherited history. It also changes the error for an unknown `sessionId` on `session/prompt`, `session/set_model`, `session/set_mode` and `session/set_config_option` from `-32602` to `-32002`, and approvals raised by an `Ask` rule now apply to that one call only. Iris's ACP turn already falls back to `session/new` on any `session/load` error (packages/adapter-acp/src/turn.ts), so the error-code change needs no fix.

- Claude Code [2.1.335](https://github.com/anthropics/claude-code/releases/tag/v2.1.335) (Dec 3) fixes the result of a running command going missing from the transcript when `claude -p` is stopped with SIGTERM, which is how Iris's Claude leg stops and steers a turn (`child.kill()` in packages/adapter-claude/src/cli-runtime.ts). It also adds an `Interrupt` hook event that says whether a person, another session or the system stopped a turn, and `/desktop` on Linux. News only: steer/cancel transcripts should be more complete on 2.1.335+.

**Tasks for the planning agent**

- [ ] Offer "branch this chat" for ACP legs whose `initialize` reply advertises `sessionCapabilities.fork`, calling `session/fork` instead of replaying the thread into a new session, and hide it for agents that don't — Antigravity CLI 1.5.23 now supports the standard fork method, so a branch starts instantly without re-sending history. Label: `[AGENT][LOCAL]` · Priority: P3 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.23

## 2026-12-04

**News and updates**

- The NSA [advised an immediate move to post-quantum cryptography](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/) on Dec 2 after "frontier SI companies" disclosed new cryptanalysis, and Amazon, Anthropic, Apple, Cloudflare, Google, Meta, Microsoft, OpenAI and Oracle [backed it](https://www.anthropic.com/news/joint-statement-post-quantum-cryptography). No paper is out yet, but the advisory's inventory list names every elliptic curve except P-384/P-521 and EdDSA, which Filippo Valsorda [reads](https://words.filippo.io/nsa-advisory/) as 256-bit curves (P-256, X25519, Ed25519) being weaker than thought, while ML-KEM/ML-DSA are fine and X25519MLKEM768 hybrids are explicitly allowed; GitGuardian's [summary](https://blog.gitguardian.com/post-quantum-cryptography-anthropic-nsa/) adds that the separate Anthropic lattice papers (Nov 30) are impractical and don't affect ML-KEM. The joint NSA/CISA/ONCD statement says there is no immediate, widespread threat. Iris's end-to-end layer is exactly this kind of crypto: host X25519 keys (packages/host/src/keys.ts) and a SPAKE2+ ed25519 suite (packages/host/src/spake2-pair.ts) derive the session key that seals relay and tunnel traffic, so recorded traffic is the "harvest now, decrypt later" case. Tailscale [1.106.3](https://tailscale.com/changelog) (Dec 2) already adds ML-KEM-768 to WireGuard handshakes between 1.106+ peers, which covers Iris's Tailscale fallback path once both ends update. Better Stack covered it in [BREAKING: This is Not a Drill (RSA & Elliptic Curve)](https://www.youtube.com/watch?v=NQruQGdaxL8).

- Antigravity CLI [1.5.24](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.24) (Dec 4) fixes print-mode (`-p`) launches automatically resuming unrelated interrupted conversations in the background (restart auto-resume now only runs in headless server modes), and fixes the non-strict modes (default, accept-edits, auto) skipping the built-in protection of `.env`, `.git` and `~/.gemini`, explicit Ask rules and force_ask hooks during file reads and writes. Iris still polls quota with `agy -p /usage` and `agy -p /credits` (packages/usage/src/antigravity.ts) about every 10 minutes, so on older CLIs each poll was a launch that could quietly resume old work; the 12-02 row to switch to `agy usage` is no longer on the board.

- cross-spawn has a second Windows advisory ([GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), CVE-2026-137198, Dec 4): since 7.0.4 the ReDoS fix stopped doubling backslashes before a closing quote, so an argument like `C:\some\dir\\` can swallow or split the following arguments when a command runs through `cmd.exe`. Fixed in 7.1.0 / 6.0.7. News only: Iris's pnpm override already resolves cross-spawn 7.1.2.

- Codex CLI [0.174.0](https://github.com/openai/codex/releases/tag/rust-v0.174.0) (Dec 4) makes `codex exec` honor configured approvals for new chats, inherit the saved policy when resuming or forking, and decline requests that need interactive approval; Linux and Windows sandboxes now also enforce filesystem limits through symlinks and junctions. News only: headless Codex turns that relied on prompting may now be declined instead of hanging.

**Tasks for the planning agent**

- [x] Add a hybrid ML-KEM-768 step to the phone-to-host session key (mix an ML-KEM shared secret into the key that SPAKE2+ yields, e.g. with @noble/post-quantum, keeping SPAKE2+ for code authentication) and write down every 256-bit curve Iris uses (host X25519 keys, SPAKE2+ ed25519 suite) — the NSA's Dec 2 advisory points at 256-bit elliptic curves, and Iris's relay and tunnel traffic can be recorded now and decrypted later. Label: `[AGENT][LOCAL]` · Priority: P2 · https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/ (synced to BUILD_PLAN)
- [x] Move the Antigravity quota poll off `agy -p` to `agy usage --json` (keep `-p` only as a fallback) and warn in leg setup when `agy --version` is older than 1.5.24 — before 1.5.24 every `agy -p` launch could resume unrelated interrupted conversations in the background and non-strict modes skipped `.env`/`.git` protections, and Iris launches `agy -p` on every quota poll. Label: `[AGENT][LOCAL]` · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.24 (synced to BUILD_PLAN)
