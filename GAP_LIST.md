# Iris gap list: code bot, chat bot, schedule bot and image generator

> Full scan, updated 2026-12-13 on branch `fix/phone-sw-cache-ci`. This replaces the earlier version of this file, which is still in git history (`git show HEAD:GAP_LIST.md`). Sections A to E hold every row. F recommends skills to add. G names the cloud features left out. H lists each old mark that changed and why. I explains how this was checked.

**Status legend**

- ✅ **Shipped**: the code exists and the phone or host can reach it.
- 🟡 **Partial**: some code exists, but part of the feature is missing or the owner cannot reach all of it.
- 🔲 **Missing**: no working code. A function that no screen or message calls counts as missing.
- ❌ **Won't build**: decided out of scope. No row is marked this way yet.
- ⏸ **Parked**: in the BUILD_PLAN backlog, or waiting on credentials or an owner decision.
- ⚠ **Unverified**: from a search snippet or an older spec, or not traced in code during this pass.

> **Sync Rule:** Whenever a `[P0]`–`[P3]` row in [BUILD_PLAN.md](BUILD_PLAN.md) is marked `✅ done`, mark the corresponding item(s) `✅` in this file.

## Scope

- **In scope:** the code bot (coding turns, repo bots, coding chats), the chat bot (persona bots in the Bots tab), the schedule bot (schedules, routines, heartbeat), the platform under them, and the image generator.
- **Compared against:** Cursor, Claude Code, Google Antigravity, OpenAI Codex, GitHub Copilot's local agent features, Windsurf, Cline, Roo Code, Aider, OpenHands, Amp and Goose for code. Grok, ChatGPT, Gemini, Perplexity, Manus, OpenClaw, Poke and Lindy for bots. Midjourney, GPT Image, Gemini image models, Ideogram, Recraft, Krea, FLUX, Leonardo, Grok Imagine, Adobe Firefly, Magnific, ComfyUI and InvokeAI for images.
- **Left out:** features that run only on a vendor's cloud servers are named in section G and not scored. A hosted model API that Iris calls from this PC is in scope.
- **Evidence:** each Iris mark cites a file and line. Lines were checked by grep or a file read in this session. A few came from earlier reads and were not all re-read after the final edit. "Not found" means a search of the named folders turned up no matching code. It does not prove the feature is absent everywhere.
- **Competitor sources:** search snippets, vendor changelogs and third-party pages. The Claude Code docs fetch was stopped before it returned, so Claude Code rows rest on snippets and carry ⚠ where that matters.
- **Not covered:** no build, test run or device check was done for this file. Device results are cited only where BUILD_PLAN records them.

## Counts

| Section | ✅ Shipped | 🟡 Partial | 🔲 Missing | ❌ Won't build | ⏸ Parked | ⚠ Unverified | Rows |
|---|---:|---:|---:|---:|---:|---:|---:|
| A. Code bot | 49 | 28 | 22 | 0 | 0 | 21 | 120 |
| B. Chat bot | 28 | 14 | 20 | 0 | 1 | 5 | 68 |
| C. Schedule bot | 23 | 7 | 9 | 0 | 0 | 2 | 41 |
| D. Platform | 18 | 14 | 12 | 0 | 0 | 8 | 52 |
| E. Image generator | 25 | 10 | 37 | 0 | 1 | 3 | 76 |
| **Total** | **143** | **73** | **100** | **0** | **2** | **39** | **357** |

Section F lists 17 skills, ranked. Section G names 10 excluded cloud features. Section H checks 100 old ✅ marks. Section I holds the limits. The counts above cover sections A to E only.

## How to read a row

Each row gives its status, the feature in bold, the products it comes from in parentheses, what Iris does with file and line evidence, and the gap with the place a fix would go.

- **Phone-reachable:** a control in the Android app or PWA sends the request.
- **Host-only:** the host has a handler, but no client in `apps/` sends the request. The owner cannot reach it from a screen, so it is 🟡 at most.
- **Spec only:** a function that returns a configuration object and runs nothing. It is 🔲.

---

## A. Code bot

Compared against Cursor, Claude Code, Antigravity, Codex, Copilot's local agent, Windsurf, Cline, Roo Code, Aider, OpenHands, Amp and Goose.

### A1. Editing and code intelligence

- ✅ **Cross-file atomic edits with rollback** (Cursor, Aider). Iris: `atomicCrossFileEdit` rolls back every touched file when one edit fails (`packages/host/src/pool-atomic.ts:44`), exposed as the `atomic_edit` tool (`pool-tools.ts:512`). Gap: rollback covers files only, not shell side effects.
- ✅ **Line-range edits** (Claude Code, Cline). Iris: `editFileLineRange` takes a start line and an end line (`pool-atomic.ts:20`).
- 🟡 **Language-server hover, go to definition and rename** (Cursor, Claude Code, Antigravity, Windsurf). Iris: `lsp_symbol` offers `hover`, `go_to_definition` and `rename_symbol` (`pool-lsp.ts:10`, `runLspTool` at `:80`). It parses with the TypeScript compiler API (`pool-lsp.ts:62`, `:72`), so only TypeScript and JavaScript work. Gap: Python, Rust and Go servers, and workspace-wide rename.
- 🔲 **Code actions and quick fixes** (auto-import, lint fixes) (Cursor, Windsurf). Iris: none. `pool-lsp.ts` has no code-action call. Gap: a `code_actions` action on the TypeScript fix API.
- 🟡 **Find all references** (Cursor, Antigravity). Iris: `find_references` (`pool-tools.ts:461`, dispatched at `pool-runtime.ts:1066`) matches by name. The language-server actions do not include references (`pool-lsp.ts:10`). Gap: resolve references through a language server.
- 🔲 **AST-aware structural edits** (Aider, Cursor). Iris: edits are text and line ranges only. `pool-atomic.ts` has no AST transform. Gap: a structural rewrite, TypeScript first.
- ✅ **Repo map ranked by centrality** (Aider). Iris: `buildRepoMap` ranks symbols with PageRank (`packages/host/src/pool-repomap.ts:77`; the PageRank comment is at `:76`) over the TypeScript AST (`:20`).
- 🔲 **Repo map for other languages** (Aider, Cursor). Iris: the parser is the TypeScript compiler API only (`pool-repomap.ts:20`). Gap: tree-sitter grammars for Python, Go and Rust.
- ✅ **Symbol search and file outline** (Cursor, Claude Code). Iris: `find_symbol` (`pool-tools.ts:715`) and `get_outline` (`pool-tools.ts:311`, with `pool-outline.ts`).
- 🟡 **Semantic code search** (Cursor's codebase index, Windsurf). Iris: `semantic_search` is cached BM25-style lexical ranking over tracked files, refreshed by `fs.watch` (`packages/host/src/pool-semantic.ts:59`, `:74`). It uses no embeddings. Gap: embeddings or hybrid ranking.
- ✅ **Stale-file guard on edits** (Claude Code, Cursor). Iris: `read_file` records each file's modification time. An edit is refused when the file changed on disk since that read ("Stale-file guard", `pool-rules.ts:74–113`, applied at `pool-runtime.ts:874–880`). Gap: the check compares modification time, not a content hash.
- ✅ **Read PDF, DOCX and XLSX** (Claude Code, Antigravity). Iris: `inspect_document` (`pool-tools.ts:496`) parses PDF, DOCX and XLSX (`pool-doc-inspect.ts:10–74`). Gap: PPTX (next row) and image comparison.
- 🔲 **Read PPTX decks** (Claude Code, Antigravity). Iris: `pool-doc-inspect.ts` has no PPTX path. Gap: a PPTX reader.
- ✅ **Create office documents: DOCX, PDF, PPTX, XLSX, CSV, Markdown, text and HTML** (Antigravity artifacts, Claude Code file output). Iris: `create_document` (`bot-tool-defs.ts:33`) takes a kind from `DOC_KINDS` (`packages/host/src/documents/spec.ts:4`) and renders with `render-docx.ts`, `render-pdf.ts`, `render-pptx.ts`, `render-xlsx.ts`, `render-html.ts` and `render-text.ts`. Charts come from `chart-svg.ts` and `chart-pie.ts`.
- 🔲 **Image diff and visual regression** (Antigravity, Cursor). Iris: `browser_action` takes screenshots (`pool-browser.ts:19`), but no pixel comparison was found. Gap: a pixel diff between two captures.
- 🟡 **Notebook cell edits** (Claude Code, Cursor). Iris: `notebook_edit` reads, edits, adds and deletes cells in `.ipynb` files (`pool-notebook.ts:5`).
- 🔲 **Notebook execution and cell outputs** (Claude Code, Cursor). Iris: `pool-notebook.ts` has no execute action and no kernel. Gap: a Jupyter kernel bridge under the approval gate.
- ⚠ **Post-edit diagnostics from the editor** (Cursor, Claude Code's IDE mode). Iris: `pool-diagnostics.ts` exists. Its call sites were not traced.
- ✅ **Scoped checks after edits** (Cursor's test loop). Iris: `detectFastVerifyCommand` picks a check from the changed files (TypeScript, Python and Rust flags at `pool-verify.ts:12–15`) and returns null when only docs or text changed (`pool-verify.ts:6`).
- ⚠ **Live editor context: open tabs, cursor position, linter squiggles** (Windsurf Cascade, Cursor). Iris: no editor extension found in the package folders. Not searched further.

### A2. Terminal, execution and background tasks

- ✅ **Persistent shell sessions** (Claude Code, Antigravity, Cursor). Iris: `startShellSession`, `readShellSession`, `sendShellInput`, `killShellSession` and `listShellSessionRows` in `packages/host/src/pool-shells.ts:24–92`, exposed as the `shell_session` tool (`pool-tools.ts:822`).
- ⚠ **Live command output in the chat card** (Cursor, Claude Code). Iris: the host has an output callback (`onOutputChunk`, `pool-runtime.ts:1260`). No control message or phone code names output chunks (a search of `control.ts` and `apps/phone/www` found none), so the chat card may not show live output. Confirm on a device.
- ✅ **Command policy: hard-deny patterns and repo allow and deny rules** (Claude Code permission rules, Cursor allowlist). Iris: `evaluateCommandPolicy` (`pool-policy.ts:20`) runs before the approval prompt (`pool-runtime.ts:1231`). It reads `.iris/permissions.json` allow and deny patterns (`pool-policy.ts:30–36`).
- 🟡 **Allow, ask and deny rules for every tool** (Claude Code, Grok Build). Iris: the policy runs on the command path (`pool-runtime.ts:1231`, `:1284`). File edits are gated by the approval ladder and the stale-file guard, not by allow and deny rules. Gap: one rule resolver for `write_file`, `edit_file` and `mcp_call`.
- ✅ **Background task list with Kill** (Claude Code's task list). Iris: the Background Tasks sheet (`apps/phone/www/tasks-sheet.js`, opened from `boot.js:2124–2127`) lists shell sessions and kills one. The host answers `tasks_list` with shell rows (`packages/host/src/control.ts:1909–1910`). Gap: runs, subagents, schedules and image jobs are not listed.
- 🔲 **OS-level sandbox for commands** (Codex, Antigravity, Cursor). Iris: no OS isolation found. The word "sandbox" appears only in the isolated-worktree chat mode (`packages/host/src/chat-modes.ts:12`, `:52–53`, `:135–141`). Gap: a Windows AppContainer or job-object wrapper in `pool-shells.ts`.
- 🔲 **Per-host network allowlist for commands** (Cursor, Antigravity). Iris: the command policy denies some `curl` patterns (`packages/host/src/p0-4-6.test.ts:27–31`), but there is no per-host allowlist. Gap: an allowlist in `pool-policy.ts`.
- ⚠ **Goal mode: keep working until a check passes** (Cursor, Grok Build). Iris: not traced. Gap: a loop in `pool-runtime.ts` that re-prompts until `pool-verify.ts` passes.
- ⚠ **Monitors: script output becomes notifications** (Antigravity, Cursor). Iris: not traced.

### A3. Planning, review and verification

- 🟡 **Plan mode with step-by-step approval** (Claude Code plan mode, Cursor, Antigravity Proceed). Iris: `plan-mode.js` has **Add to BUILD_PLAN.md** (line 114), **Run Step** (line 116) and **Proceed** (line 117). `boot.js:1120–1125` saves the plan and runs one step in agent mode. A read-only tool set is used when planning (`READ_ONLY_TOOLS`, `pool-runtime.ts:311`; used at `:1636`). Gap: comments on plan steps.
- 🔲 **Inline comments on a plan or artifact** (Antigravity artifact comments, Cursor). Iris: `plan-mode.js` has no comment control. Gap: a comment thread per plan step.
- ✅ **Mid-turn steering** (Cursor, Claude Code). Iris: `steerPoolTurn` (`pool-runtime.ts:343`) queues a message that the running pool turn reads at its next step. Whether CLI legs accept steering was not traced.
- ✅ **One-tap fix card for a failing check** (Cursor, Claude Code). Iris: `apps/phone/www/quick-chips.js` `extractFailureSummary` (`:9`) and `failureCardHtml` (`:19`) show a **Fix failing test** card when tool output shows a test, type or lint failure. `chat-ui.js:4` imports them. The general follow-up chips are missing (see B1).
- ⚠ **Code review and security review commands** (Claude Code, Copilot review). Iris: `slash-translator.ts` exists. Review commands were not traced.
- ✅ **Best-of-N in isolated worktrees** (Cursor, Windsurf). Iris: `pool-best-of-n.ts` races models on isolated worktrees (`withTempWorktree` from `pool-worktree.ts`, `:3`, `:49`, `:61`).
- 🟡 **Question to the owner during a run** (Claude Code `AskUserQuestion`, Antigravity). Iris: a Claude leg's question is surfaced to the phone (`packages/host/src/control.ts:1069`; `packages/adapter-claude/src/stream-json.ts:7`). Iris's own pool turns have no question tool.

### A4. Subagents, workflows and orchestration

- ✅ **Subagents, with optional worktrees** (Claude Code, Cursor, Antigravity, Copilot). Iris: `spawn_subagents` (`pool-tools.ts:623`) runs each task in a temporary worktree when `worktree` is set (`pool-runtime.ts:1325–1351`).
- 🟡 **Live view of agent events, with filters and read-aloud** (Antigravity's live view, Claude Code). Iris: `apps/phone/www/live-edit-ui.js` lists the agent's thinking, tool calls and edits in order, with category filters (`live-filter.js`) and a narrator (`live-speech.js`). Per-worker cards with model, token spend and worktree diff are not confirmed.
- 🟡 **Typed subagent roles with tool limits** (Claude Code's explore and plan agents, Antigravity). Iris: `role` is a free-text string (`pool-tools.ts:635`). No role registry and no read-only role.
- 🟡 **Agent-to-agent messages** (Claude Code agent teams, Grok). Iris: bots ask each other with `ask_bot` (`bot-tool-defs.ts:17`). `bot-peers.ts` caps a chain at three bots (`MAX_BOT_CHAIN`, line 4) and calls at four per turn (`MAX_BOT_CALLS`, line 6). Coding subagents cannot message each other.
- ⚠ **Agent team with a shared task board** (Claude Code teams, Antigravity). Iris: not traced.
- 🟡 **Scripted workflow graphs** (Antigravity workflows, n8n-style canvases). Iris: `arena-workflow.ts` saves graphs to `workflows.json` (`:23`, `saveWorkflow` `:36`) and has `executeWorkflowGraph` (`:55`). The phone canvas saves graphs (`boot.js:3210`), but that palette item passes no run handler. The Run button calls `onRun` (`arena-ui.js:37`, `:61`), so it does nothing.
- ⚠ **Background subagents that do not block the turn** (Claude Code, Antigravity). Iris: not confirmed whether `spawn_subagents` waits for its workers.
- 🟡 **Parallel work across repos** (Antigravity teamwork, Cursor multi-repo). Iris: `cross-repo.ts`, `repo-switcher.js` and `workspace-lock.ts` exist. A chat holds one locked repo. BUILD_PLAN row 64 adds an edit-other-repos toggle: built and tested, not live until the host restarts.
- 🟡 **Multi-model arena with votes** (LobeChat, Open WebUI). Iris: the phone's Multi-Model Arena sheet sends `arena_vote` (`boot.js:3211`), which the host records with `recordArenaVote` (`control.ts:1969–1970`). The run path that fills the arena was not traced.

### A5. Checkpoints, branches, git and worktrees

- 🟡 **Turn-level revert** (Claude Code `/rewind`, Cursor restore checkpoint). Iris: git checkpoints (`packages/host/src/checkpoints.ts`: `createCheckpoint` `:46`, `listCheckpoints` `:89`, `rewindToCheckpoint` `:97`). The phone's revert button targets the latest turn.
- 🔲 **Per-message rewind of code and chat together** (Claude Code `/rewind`). Iris: checkpoints are per turn. No checkpoint id per message was found. Gap: a checkpoint id on each user message in `bot-threads.ts`.
- 🔲 **Per-tool-step checkpoints** (Cline, Roo Code). Iris: none. Checkpoints are taken per turn. Gap: a snapshot after each tool step.
- 🟡 **Branch a coding chat at a message** (Claude Code `--fork-session`). Iris: `apps/phone/www/branch-chat.js` (`canBranch` `:3`, `branchTargetOf` `:11`) offers **Branch this chat** (`chat-ui.js:324`) only on legs that report session fork. Bot threads have no fork action.
- ✅ **Edit a previous message and resend** (ChatGPT, Claude). Iris: the coding chat's edit control copies the message into the composer (`boot.js:3271–3276`). Bot threads have no edit control (B1).
- ✅ **Git helpers: branch, commit, pull request** (Cursor, Copilot, Antigravity). Iris: `runGitHelper` (`pool-atomic.ts:101`) with `commit`, `create_pr` (`gh pr create`, `:130`) and `conflicts` actions (`:100–106`), exposed as the `git_helper` tool (`pool-tools.ts:540`, dispatched at `pool-runtime.ts:1107`).
- ⚠ **Reply to pull-request review comments** (Copilot, Claude Code GitHub). Iris: the GitHub routine kind watches pull requests and mentions (`packages/host/src/triggers/routines.ts:17`, `:72–73`). A search for review-comment code found one match, in `p2-platform.ts`, which was not traced.
- 🔲 **GitLab merge requests** (GitLab). Iris: no GitLab code found in `packages/host/src` or `apps/phone/www`. The git helper uses `gh` (GitHub) only (`pool-atomic.ts:130`).
- ✅ **Git worktrees per task or subagent** (Claude Code `-w`, Cursor, Antigravity). Iris: `pool-worktree.ts` (`withTempWorktree`) and `bot-worktree.ts`.
- 🟡 **Auto-commit each verified edit, with one-step undo** (Aider, Cline). Iris: `undoLastIrisCommit` (`pool-atomic.ts:165`) is reached through `control.ts:2970`. `autoCommitVerifiedEdit` (`pool-atomic.ts:142`) has no production caller, so nothing commits by itself. Gap: call it after a passing `pool-verify.ts` result, behind a setting.
- 🟡 **Accept and reject each diff hunk in chat** (Cursor, Antigravity review). Iris: the chat renders **Accept** and **Reject** hunk buttons (`chat-ui.js:126`), and `boot.js:3253` and `:3311–3314` handle them. `diff-deck.js` and `diff-sheet.js` exist. Partial staging was not confirmed.
- ✅ **Sandbox chat mode with patch review** (Cursor background agents, Claude Code worktrees). Iris: the **sandbox** chat mode runs in an isolated git worktree (`chat-modes.ts:135–141`). The patch is saved (`saveSandboxPatch`, `:163`), then applied or discarded (`applySandboxPatch` `:187`, `discardSandboxPatch` `:183`) through `sandbox_apply` and `sandbox_discard` (`control.ts:583–584`, handlers `:2802–2818`).
- ⚠ **Resume a coding run after the app quits** (Cursor local agents). Iris: CLI sessions persist (`packages/host/src/cli-sessions.ts`). Resuming a pool turn was not traced.

### A6. Rules, modes, memory, context and skills

- ✅ **Built-in chat modes: agent, plan, ask, debug, review and sandbox** (Cursor modes, Roo Code modes). Iris: `ChatMode` is `agent | plan | ask | debug | review | sandbox` (`packages/host/src/chat-modes.ts:3`, `:12`, `:20`).
- 🔲 **Custom mode builder with per-mode tool subsets** (Roo Code custom modes, Cursor custom modes). Iris: the modes are fixed. Bot profiles fix the tool sets (see A7). Gap: a mode editor that saves a system prompt and a tool list.
- ✅ **AGENTS.md loaded into the coding context** (Codex, Copilot, Claude Code, Cursor). Iris: `pool-context.ts:65–69` loads an AGENTS.md excerpt into the repo snapshot ("Repo rules (AGENTS.md excerpt)").
- ✅ **Scoped rules matched by file glob** (Cursor `.mdc` rules). Iris: `loadScopedRules` (`pool-rules.ts:42`) reads `.iris/rules/*.mdc` and `.cursor/rules/*.mdc`, honours `alwaysApply` and `globs` (fields at `:6–7`, frontmatter at `:26–29`, loader at `:41–63`), and runs from `pool-context.ts:89`.
- 🔲 **Read CLAUDE.md and `.claude/rules` in coding turns** (Claude Code). Iris: `pool-context.ts` reads AGENTS.md only. CLAUDE.md is read by the workspace importer (`packages/host/src/workspace-import.ts:115`), not by coding turns.
- ✅ **Persistent memory per repo, bot and chat** (Claude Code memory, Windsurf memories, Grok memory). Iris: `repo-memory.ts`, `bot-memory.ts` and `chat-memory.ts`. The `save_memory` tool (`pool-tools.ts:676`, `pool-runtime.ts:1206`) writes to them.
- 🟡 **Memory viewer and editor on the phone** (ChatGPT memory management, Grok memory). Iris: `bot_memory_list`, `bot_memory_update` and `bot_memory_delete` exist as host messages (`packages/host/src/control-bot-extras.ts:63–65`, cases at `:168–175`). No phone or desktop sender was found in `apps/phone/www`.
- ⚠ **Memory provenance on replies** (ChatGPT shows which memories a reply used). Iris: not found in the reply path. Not searched further.
- ✅ **Context compaction** (Claude Code `/compact`, Codex, Grok auto-compact). Iris: `pool-compact.ts` and `bot-compact.ts` exist. The trigger logic was not traced.
- ⚠ **Context usage meter** (Claude Code `/context`). Iris: not traced.
- ✅ **Import agent setup into repo memory** (Grok imports from other tools). Iris: the Workspace and Credential Importer (`apps/phone/www/import-sheet.js`, opened from `boot.js:62`) reads AGENTS.md, CLAUDE.md, GEMINI.md and CONVENTIONS.md (`workspace-import.ts:115`) and records a summary to repo memory. It copies no keys. It does not import chat sessions (A10).
- ✅ **SKILL.md packages from several folders** (Antigravity, Cursor, Codex). Iris: `discoverSkills` (`packages/host/src/skill-loader.ts:29`, folders at `:33–35`) reads `~/.iris/skills`, `<repo>/.agents/skills` and `<repo>/.cursor/skills`.
- 🔲 **`.claude/skills` discovery** (Claude Code). Iris: `skill-loader.ts` does not read `.claude/skills` (searched `packages/host/src`).
- ✅ **Skill tools the model can call: load and save** (Claude Code skills). Iris: `load_skill` (`pool-tools.ts:775`) and `save_skill` (`pool-tools.ts:788`) write `~/.iris/skills/<slug>/SKILL.md` (`skill-loader.ts:86–98`). Delete is at `:106`.
- ⚠ **Invoking a skill by slash name** (Claude Code, Grok). Iris: not traced.
- 🟡 **Plugins: install, enable, disable and marketplace** (Claude Code plugins, Cursor, Copilot agent plugins). Iris: `packageIrisPlugin` and `listIrisPlugins` (`packages/host/src/p2-platform.ts:77`, `:86`) pack and list plugins. Install, enable, disable and a source list are missing.
- ⚠ **User-defined slash commands** (Claude Code `.claude/commands`). Iris: `slash-translator.ts` exists. No user-command loader was found.
- 🟡 **MCP client: list and call tools** (Claude Code, Cursor, Antigravity). Iris: `mcp_list` (`pool-tools.ts:728`) and `mcp_call` (`pool-tools.ts:737`), dispatched at `pool-runtime.ts:1184–1194`, with `pool-mcp.ts`.
- 🟡 **MCP over HTTP with OAuth** (Claude Code remote MCP, Cursor). Iris: `packages/host/src/mcp-http.ts` has OAuth endpoint templates for Google and Slack (`:33–58`). PKCE was not found. The bot sign-in flow is parked (⏸, see B5).
- ⚠ **MCP tools loaded only when needed** (Antigravity). Iris: not traced.

### A7. Hooks, permissions and approvals

- 🟡 **PreToolUse and PostToolUse hooks** (Claude Code, Cursor). Iris: `runLifecycleHook` (`packages/host/src/pool-policy.ts:54`) reads `.iris/hooks.json`. It runs at `pool-runtime.ts:1237` (PreToolUse) and `:1272` (PostToolUse), on the command path only. `write_file`, `edit_file` and `mcp_call` fire no hooks.
- 🔲 **Stop, SessionStart, UserPromptSubmit and PreCompact hooks** (Claude Code, Cursor). Iris: `HookEventName` is `PreToolUse | PostToolUse | Stop` (`pool-policy.ts:51`). `Stop` is declared, and no call site runs it. The other three are missing.
- ⚠ **Hooks that rewrite arguments or output, or add a message** (Claude Code). Iris: the hook result shape beyond "blocked" was not traced.
- ✅ **Approval levels: Turbo, Auto, Ask and Ultra safe** (Claude Code modes, Cursor, Grok). Iris: the phone sets the level (`boot.js:823–824`, with the comment listing the four levels). `needsPhoneApproval` (`packages/host/src/approval-ladder.ts:50`) gates each tool call. Bot levels come from `bot-run.ts:115`.
- 🔲 **Classifier that decides automatically in Auto mode** (Claude Code auto mode, Cursor Auto-review). Iris: Auto is rule-based (`approval-ladder.ts`). A model judge exists for routines only (`packages/host/src/triggers/judge.ts:18`). Gap: a yes-or-no check for tool calls the rules leave open.
- ✅ **Always-approve mode** (Claude Code, Grok). Iris: Turbo. Command hard-deny rules still block, because they run before the approval step (`pool-runtime.ts:1231`).
- 🟡 **Per-bot secrets** (Copilot secrets, Grok connectors). Iris: `bot_secret_save`, `bot_secrets_list` and `bot_secret_delete` (`control-bot-extras.ts:54–56`, cases `:118–125`). No phone or desktop sender was found.
- ✅ **Phone approvals that time out safely** (Iris-specific). Iris: phone approvals expire after 2 minutes (`PHONE_APPROVAL_TIMEOUT_MS`, `packages/host/src/approvals.ts:6`) and bot approvals after 30 minutes (`BOT_APPROVAL_TIMEOUT_MS`, `approvals.ts:9`). A timeout takes the last option offered (`approvals.ts:34`).
- ✅ **Watch Claude Code sessions from Iris** (Iris-specific). Iris: `packages/host/src/claude-activity.ts:157–190` applies Claude Code's own `UserPromptSubmit`, `Stop` and `SessionEnd` hook events to a session marker.

### A8. Browser and UI verification

- ✅ **Headless browser actions** (Claude Code with Chrome, Antigravity's browser agent, Cursor). Iris: `browser_action` (`pool-tools.ts:753`) offers `navigate`, `extract`, `click`, `fill`, `screenshot`, `verify_ui` and `takeover` (enum at `:761`; type at `pool-browser.ts:19`).
- ✅ **Console and network error capture** (Antigravity, Cline, Devin). Iris: up to 40 console errors and 40 HTTP 400-and-up responses are kept (`pool-browser.ts:40`, `:69–78`).
- ✅ **Human takeover and resume** (Devin, Antigravity). Iris: `waitForHumanTakeover` waits up to 180 seconds by default (`pool-browser.ts:54`), reached through the `takeover` action.
- 🟡 **Automatic UI check after frontend edits** (Antigravity). Iris: `verify_ui` (`pool-browser.ts:110`, `:117`) runs only when the model calls it. Gap: a post-edit call from `pool-verify.ts` for web files, with the screenshot attached to the reply.
- 🟡 **In-app preview of a running app** (Antigravity's built-in browser, Cursor). Iris: `apps/phone/www/preview-ui.js` exists. Gap: an element picker and design edits.
- ⚠ **Design mode: pick an element and edit it** (Cursor design mode, Antigravity). Iris: no element picker was checked in `preview-ui.js`.
- 🔲 **Computer use: drive desktop apps from screenshots** (Claude Code computer use, Antigravity, Manus). Iris: `device_action` (`pool-tools.ts:805`) covers clipboard read, opening a URL and notifications only.
- ⚠ **Domain allowlist for the agent's browser** (Antigravity). Iris: not traced in `pool-browser.ts`.

### A9. Models, CLI legs and cost

- ✅ **Coding through external agent CLIs** (Claude Code, Codex, Cursor, Antigravity). Iris: `cli-leg-specs.ts` and `cli-leg-run.ts` send a coding turn to a CLI. Adapters live in `packages/adapter-*`.
- ✅ **Reasoning effort per turn** (Claude Code `/effort`, Codex). Iris: `cli-leg-specs.ts:122` finds a `reasoning_effort` or `thought_level` option the CLI offers and sets it (`:128`, `:151`). Model ids can also carry effort (`:73–85`).
- 🔲 **Fast-mode toggle** (Claude Code `/fast`, Codex). Iris: no toggle. Venice has a separate fast model entry (`packages/host/src/pool-models.ts:15–16`). CLI model ids can carry `fast=true` (`cli-leg-specs.ts:73`). That is a model choice, not a switch.
- ✅ **Tiered model routing with automatic shift by difficulty** (Cursor's router). Iris: three tiers, savings, balanced and expensive (`packages/host/src/tier-shift.ts:4–5`). Difficulty maps to a tier (`:165–167`), with weights at `:172–174`.
- ⚠ **Planner and executor model pair** (Antigravity orchestrator). Iris: not traced.
- ✅ **Monthly spend cap and soft throttle** (Cursor, Claude Code). Iris: `budget-guard.ts` holds a monthly cap of $25 by default (`:12–13`, `:26`) and a soft throttle at 80% (`:27`). `pool-spend-day.ts` tracks daily spend.
- ✅ **Usage by model, effort and window** (Claude Code `/usage`). Iris: the leaderboard has By model and By effort tables per window (`packages/host/src/cost-breakdown.ts`, `apps/phone/www/cost-breakdown-html.js`, `costs-sheet.js`). BUILD_PLAN row 63.
- 🟡 **Usage by session and by tool** (Claude Code `/usage`). Iris: not confirmed.

### A10. Session UX and input

- 🟡 **Search across all chats** (Cursor, Claude Code resume, Grok). Iris: the **Search All Threads** command (`boot.js:3207`) asks the host for the chat list and opens a search sheet (`boot.js:806–813`, `:1955–1957`). Whether it matches message text or only titles was not traced.
- 🔲 **Export a chat transcript** (Grok `/export`, Claude Code export). Iris: bot threads have no export action (`bots-tab.js`, `bots-thread-html.js`). The coding chat's **Artifact & Export** pane exports one artifact (`boot.js:3298–3308`), not a transcript.
- ✅ **Resume and continue sessions** (Claude Code `--resume` and `--continue`). Iris: bot threads persist (`bot-threads.ts`), and CLI sessions persist (`cli-sessions.ts`).
- 🔲 **Import another tool's chat sessions** (Grok imports from other tools). Iris: `import-sheet.js` imports setup, not sessions (A6).
- 🔲 **Side question during a run** (Antigravity side questions, Cursor side chats). Iris: no side-chat module in `apps/phone/www`. `apps/phone/src/side-chat.test.ts` exists, but the module it covers is not in `www`.
- ✅ **Persistent send queue** (Grok, Cursor queued messages). Iris: `queue-store.js` keeps unsent messages across socket drops and restarts (`QUEUE_LIMIT` = 50 at `queue-store.js:6`, `:27`, `:39`).
- ✅ **Stop a running turn** (Cursor, Claude Code Esc). Iris: the coding chat's Stop sends `stop` (`boot.js:603–611`, `:1091`). The host ends every run in progress: command-line, Claude, pool and cloud coding (`packages/host/src/control.ts:1796–1802`). Bot threads have no Stop control (B1).
- ✅ **Regenerate the last coding reply** (ChatGPT, Claude). Iris: the coding chat has a **↻ Regen** control (`apps/phone/www/chat-ui.js:321`). Bot threads have none (B1).
- ✅ **Picture input** (Grok, ChatGPT, Claude). Iris: the bot composer has a **photo** action (`apps/phone/www/bots-tab.js:943`), and `photo-shrink.js` resizes pictures before sending. Bot images go out with the message (`bots-tab.js:589`).
- ✅ **Voice dictation into the composer** (Grok, Antigravity, ChatGPT). Iris: `apps/phone/www/voice.js` runs continuous recognition (`rec.continuous`, line 78). The bot composer has a **mic** action (`bots-tab.js:922`).
- ✅ **New-message line above unseen items** (common in chat apps). Iris: `chat-new-line.js` and `chat-unseen.js` draw a line above the first unseen item. The seen mark is kept per chat (`boot.js:788–800`). BUILD_PLAN row 60. Coding chat only: bot threads record seen state (`bots-tab.js:588`) but no divider was traced.
- ⚠ **@file mentions in the composer** (Claude Code `@path`, Antigravity). Iris: not searched.
- ✅ **Mermaid diagrams with a source toggle** (Claude artifacts, Cursor). Iris: `apps/phone/www/rich-markdown.js:303` renders Mermaid with a source disclosure.
- ✅ **Math rendering, inline and block** (Claude, ChatGPT). Iris: `rich-markdown.js:40` (`renderMathExpr`), inline at `:106`, block at `:292`.
- ✅ **Copy button on every code block** (ChatGPT, Claude). Iris: the `[data-copy-code]` handler (`apps/phone/www/boot.js:3187`).
- 🟡 **Artifact side pane with versions** (Claude artifacts, Antigravity artifacts). Iris: `apps/phone/www/artifact-pane.js` and the **Artifact & Export** pane (`boot.js:3298–3308`). Version history and sandboxing were not confirmed.
- ⚠ **Vim input mode and status line** (Grok, Claude Code). Iris: not searched. Low priority.


## B. Chat bot

Compared against ChatGPT (including custom GPTs and projects), Grok (chat, voice, automations), Perplexity, Gemini, Claude projects, Manus, OpenClaw, Poke and Lindy.

### B1. Replies and reading

- 🟡 **Stream replies as they arrive** (ChatGPT, Grok, Claude). Iris: a typewriter reveal (`apps/phone/www/stream-reveal.js`, `REVEAL_CPS` = 34 at `:8`) runs only in the Live view (`agent-stream.js:7`, `advanceAgentReveal` at `:214`). Bot replies: the streaming render was not traced. Gap: incremental Markdown in bot threads.
- 🔲 **Regenerate a bot reply** (ChatGPT, Claude). Iris: the coding chat has **↻ Regen** (`chat-ui.js:321`). Bot threads have no regenerate control (`bots-thread-html.js`, `bots-tab.js`).
- 🔲 **Retry with another model** (Grok, Perplexity). Iris: no retry control in bot threads. Gap: a model picker on retry.
- 🔲 **Thumbs up or down on a reply** (ChatGPT, Grok). Iris: none found in the bot or chat files.
- 🔲 **Stop a bot reply** (ChatGPT, Claude). Iris: bot threads send no stop message (`bots-tab.js`, `bot-voice.js`). The host's `stop` covers coding runs (`packages/host/src/control.ts:1796–1802`). Gap: a Stop control in bot threads, and confirmation that it interrupts bot pool turns.
- 🟡 **Export a bot reply to PDF, DOCX, XLSX or CSV** (ChatGPT, Claude). Iris: bots save the documents they create (**doc** action, `bots-tab.js:907–908`). The coding chat's **Artifact & Export** pane exports one artifact (`boot.js:3298–3308`). Gap: an export control on any reply or table.
- 🔲 **Edit a message in a bot thread and resend** (ChatGPT, Claude). Iris: coding chat only (`boot.js:3271–3276`, A5).
- 🟡 **Follow-up chips under each reply** (Perplexity, ChatGPT). Iris: the coding chat shows four chips, Simplify, Deeper, Verify and Turn into Schedule (`apps/phone/www/chat-ux.js:8–13`, `followUpChipsHtml` at `:15`, used by `chat-ui.js:7`). Bot threads show none. Gap: chips in bot threads, plus Ask another bot and Export PDF.
- ✅ **Rich replies: Markdown, tables, HTML, SVG charts and canvas graphs** (ChatGPT canvas, Claude artifacts). Iris: `bots-thread-html.js` renders Markdown, fenced HTML and SVG, raw media, and canvas graphs (`:5–8`, `:61–64`). See B5 on sandboxing.
- ✅ **Read a reply aloud** (ChatGPT voice, Grok). Iris: a **Read aloud** control on each bot message (`bots-thread-html.js:123`) and the Bots tab's **speak** action (`bots-tab.js:919`).
- ✅ **Voice conversation overlay** (ChatGPT voice, Grok voice). Iris: the **voice** and **call** actions open the voice overlay (`bots-tab.js:891–901`). `bot-voice.js:2` describes it as a voice conversation. It is turn-based (B2).
- ✅ **Dictation into the bot composer** (ChatGPT, Grok). Iris: the **mic** action (`bots-tab.js:922`), with `voice.js` continuous recognition (`:78`).
- ✅ **Attach a photo to a bot message** (ChatGPT, Grok, Claude). Iris: the **photo** action (`bots-tab.js:943`). Images go out with the message (`bots-tab.js:589`).
- ✅ **Show a generated image from the bot** (ChatGPT images, Grok Imagine). Iris: the **img** action opens an image preview (`bots-tab.js:909–911`).
- ✅ **Save a document the bot made** (ChatGPT file downloads). Iris: the **doc** action (`bots-tab.js:907–908`) asks the host for the bytes. `apps/phone/www/bot-documents.js` saves them: the Android system picker, or `~/Downloads` on desktop (the file's header comment).
- ✅ **Share a reply into another chat** (ChatGPT share, Claude share). Iris: the **share** action (`bots-tab.js:902–906`) sends the selected text, or the whole reply, to `onShareToChat`.
- 🟡 **Copy a reply with a long press** (ChatGPT, Claude). Iris: on the coding chat only (`apps/phone/www/message-copy.js`, used by `chat-ui.js:5`). Bot threads: not wired.
- 🔲 **Export a whole bot thread** (ChatGPT export, Grok export). Iris: none (A10).
- 🟡 **Search across bot threads** (ChatGPT search, Grok). Iris: the Search All Threads command (A10).
- 🔲 **Rename, pin or organise threads in folders** (ChatGPT projects, Grok folders). Iris: none found in the bot files. The Bots tab's edit action renames the bot, not the thread (`bots-tab.js:706`).
- 🔲 **Temporary chat that is not saved** (ChatGPT). Iris: none.
- 🔲 **Branch a bot thread at a message** (ChatGPT branching). Iris: none (A5).
- ⚠ **Interruptible speech (barge-in)** (ChatGPT Advanced Voice, Grok Voice). Iris: not traced in `bot-voice.js`. Turn-based voice is ✅ (B2).

### B2. Voice and audio

- ✅ **Choice of voices** (ChatGPT, Grok). Iris: device voices, or eight voices from a local neural server through `apps/phone/www/tts-voices.js`, used by `bot-voice.js` and `live-speech.js`.
- 🔲 **Voice cloning** (ElevenLabs). Iris: `buildAudioGenSpec({mode:"voice_clone"})` returns a spec only (`packages/host/src/control.ts:2290–2294`, `image-studio-pro.ts:95`). No phone sender. Gap: the engine and the upload flow.
- 🔲 **Music and sound-effect generation** (Suno, ElevenLabs). Iris: no music or sound-effect path found; the audio builder covers voice cloning only (`image-studio-pro.ts:95`).

### B3. Personas, profiles and models

- ✅ **Persona and instructions per bot** (custom GPTs, Grok personas). Iris: each bot's `systemPrompt` is part of its prompt (`packages/host/src/bot-run-types.ts:256`, "Persona (name): ...").
- ✅ **Built-in bot templates** (GPT store starters, Grok templates). Iris: `BOT_TEMPLATES` (`apps/phone/www/bots-tab-form.js:77`), opened with the **tpl** action (`bots-tab.js:695–696`).
- ⚠ **Template variables such as `{{topic}}`** (prompt-library tools). Iris: no placeholder syntax was found in `packages/host/src`. The phone was not searched for it.
- ✅ **Profile per bot: Research & Docs, Data Analyst, Repo Watcher (Read-Only), Full Agent** (Iris-specific). Iris: the selector (`bots-tab-form.js:327–331`) sets `BOT_PROFILES` (`packages/host/src/bot-profiles.ts:34`): research, analyst, repo_watcher, full. The read-only profile removes the tools listed at `bot-profiles.ts:17–32`.
- ✅ **Web search on or off per bot** (ChatGPT, Perplexity). Iris: a **Web search** option in the bot form (`bots-tab-form.js:325`; the Mode select at `:314` also offers Repo Agent) and `webTools: bot.webSearch !== false` (`bot-run.ts:259`).
- ✅ **Model tier per bot** (Cursor's router, Grok). Iris: the **tier** action (`bots-tab.js:643`), the tier checklist (`apps/phone/www/bots-tier-checklist.js`), and `tier-shift.ts`.
- 🟡 **Pick an exact model per bot** (ChatGPT model picker, Grok). Iris: a bot takes a tier, not a model. Exact model selection in the bot form was not traced.
- ✅ **Bot health badge in the bot list** (Iris). Iris: `packages/host/src/bot-health.ts` summarises each bot, and `apps/phone/www/bots-tab.js` shows it as a `botHealthTag` pill (styled in `css/bots-tab.css`).
- ✅ **Export and import a bot** (GPT sharing, Grok). Iris: **export** and **import** actions (`bots-tab.js:828`, `:858`). File based, not a link.
- ✅ **Bot list density** (ChatGPT sidebar density). Iris: the **density** action (`bots-tab.js:884`) and `bots-density.js`.
- ✅ **A bot asks another bot** (Grok multi-agent). Iris: `ask_bot` (`packages/host/src/bot-tool-defs.ts:17`). Chains stop at three bots (`bot-peers.ts:4`) and four calls per turn (`:6`).
- 🟡 **Bot memory viewer and editor** (ChatGPT memory, Grok memory). Iris: host messages `bot_memory_list`, `bot_memory_update` and `bot_memory_delete` (`control-bot-extras.ts:63–65`). No phone sender (A6).
- 🟡 **Per-bot secrets** (Copilot secrets, Grok connectors). Iris: host messages `bot_secret_save`, `bot_secrets_list` and `bot_secret_delete` (`control-bot-extras.ts:54–56`). No phone sender (A7).
- 🔲 **Share a bot by link** (GPT store, Grok bots). Iris: export and import of a file only (`bots-tab.js:828`, `:858`).
- 🔲 **Community bot gallery** (GPT store). Iris: built-in templates only (`bots-tab-form.js:77`).

### B4. Tools, knowledge and sources

- ✅ **Citations checked against tool output** (Perplexity, Grok). Iris: `appendVerifiedCitations` (`packages/host/src/bot-citations.ts:7`) is used by the bot run (`bot-run.ts:355`).
- 🟡 **Deep research with multi-step planning and cross-checks** (Grok DeepSearch, ChatGPT deep research, Perplexity). Iris: the research profile has web tools (`bot-profiles.ts:34`, `bot-run.ts:259`). No multi-phase pipeline, progress phases or cross-check step was found. A `deep_research_plan` message builds a plan from a topic (`packages/host/src/control.ts:2017–2018`), but no phone screen sends it.
- 🟡 **Search focus modes: web, academic, finance, social or code** (Perplexity focus modes). Iris: web search is on or off per bot (`bots-tab-form.js:325`). No other scope was found. The Mode select at `:314` is a different switch (chat or repo agent).
- 🔲 **Source binder: attach PDFs and links, answer from them only** (NotebookLM). Iris: none. Bot attachments are photos only (`bots-tab.js:943`).
- 🔲 **Audio overview of sources** (NotebookLM). Iris: none (B2).
- 🔲 **Local knowledge base with embeddings** (Open WebUI knowledge, NotebookLM). Iris: the semantic index is lexical and covers repo files only (`pool-semantic.ts:74`). No document or URL ingest was found.
- ✅ **Create documents: DOCX, PDF, PPTX, XLSX, CSV, Markdown, text and HTML** (ChatGPT file creation, Claude files). Iris: `create_document` (`bot-tool-defs.ts:33`) with the renderers listed in A1.
- ✅ **Generate images in a bot reply** (ChatGPT images, Grok Imagine). Iris: `generate_image` (`bot-tool-defs.ts:56`), dispatched at `pool-runtime.ts:395` and `:422`.
- 🔲 **Analyse an uploaded PDF, CSV or spreadsheet in bot chat** (ChatGPT files, Claude files). Iris: bot attachments are photos only. The file readers (`inspect_document`, `pool-tools.ts:496`) serve coding turns.
- ⚠ **Run code for analysis in a sandbox** (ChatGPT code interpreter). Iris: the Data Analyst profile exists (`bot-profiles.ts:34`). Whether a bot can run code was not traced.
- 🟡 **Calendar, email and drafts through connectors** (Gemini, Grok connectors). Iris: Google and Thunderbird connectors read mail and events (`packages/host/src/connectors/google.ts`, `thunderbird.ts`). An ICS calendar reader is built (`connectors/ics.ts`), but the live feed is blocked (BUILD_PLAN row 6).
- ⏸ **Slack, Notion, Linear, Outlook, Teams, Drive and MCP sign-in for bots** (Grok connectors, ChatGPT connectors). Iris: in the backlog. No row numbers.

### B5. Approvals and safety for bots

- ✅ **Approval levels for bots** (ChatGPT tool permissions, Grok). Iris: a bot's level (`bot-run.ts:115`) decides which tools ask (`packages/host/src/approval-ladder.ts:60–78`).
- ✅ **Document creation asks at Ask, not at Auto** (approval tiers). Iris: `packages/host/src/approval-bot.test.ts:68` asserts that `create_document` asks, and `:80` that Auto does not ask for it.
- ⚠ **Connector approval rules per action** (Grok connectors). Iris: the rules are written in `docs/features/bot-connectors.md:24`. Enforcement was not traced in this pass.
- 🔲 **Sandboxed rendering of bot HTML** (ChatGPT canvas, Claude artifacts). Iris: bot HTML and scripts render inline without a sandbox (`bots-thread-html.js:5`, `:61–64`), and the bot's system prompt says so (`bot-run-types.ts:256`). Gap: render bot HTML in a sandboxed frame. This is a safety gap.

### B6. Routing and reliability

- 🟡 **Fallback to another model when a leg fails** (Grok, Perplexity). Iris: scheduled runs fall back through a model cascade (`p2-schedule-ops.ts:8`, `:17`; C3). Bot chat: not traced in this pass.
- 🟡 **Fall back to a funded leg when one is blocked for billing or quota** (Cursor, Antigravity). Iris: a quota notice can hold a leg (`packages/host/src/quota-hold.ts`, not traced in this pass). Reported in another Iris session: the News Bot stayed on Cursor after Cursor returned "Add a payment method to continue" and did not fall back to Antigravity. That session says it added a billing-wall check to `bot-cli-fallback.ts` and restarted the host. This list does not verify it.
- ✅ **Bounded bot-to-bot calls** (Iris-specific). Iris: three-bot chains and four calls per turn (`bot-peers.ts:4–6`).

### B7. Threads and organisation

- ✅ **Persistent bot threads** (ChatGPT chats, Grok chats). Iris: `packages/host/src/bot-threads.ts`.
- ✅ **Open a schedule's thread from its run** (Iris-specific). Iris: the **open thread** action (`bots-tab.js:310`).
- 🟡 **Unseen divider in bot threads** (chat apps). Iris: bot threads record a seen mark (`bots-tab.js:588`), but no divider was traced. Coding chat has the line (A10).
- 🔲 **Projects that group chats with shared files and instructions** (ChatGPT projects, Claude projects). Iris: none. Repo locks are the closest thing.

### B8. Reach and interfaces

- ✅ **The same Bots tab on phone and desktop** (Iris-specific). Iris: both use `apps/phone/www`. `desktop-permissions.js` holds the desktop-only settings.
- ✅ **Lock-screen notifications hide reply text** (Iris-specific privacy rule). Iris: notifications use `VISIBILITY_PRIVATE` (`apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java:836`, `:873`, `:899`).
- 🔲 **Video call with a bot** (ChatGPT advanced voice video). Iris: none.
- ⚠ **Camera input in voice** (ChatGPT). Iris: the manifest has no camera permission (`AndroidManifest.xml`).

---

## C. Schedule bot

Compared against ChatGPT scheduled tasks, Gemini scheduled actions, Grok automations, Perplexity Tasks, Claude Code scheduled tasks, Poke, Lindy, OpenClaw heartbeat, n8n, Zapier and Make.

### C1. Creating schedules

- ✅ **Natural-language schedule builder** (ChatGPT tasks, Gemini scheduled actions, Grok automations). Iris: `parseNaturalSchedule` (`packages/host/src/schedule-nl.ts:13`), the builder sheet (`apps/phone/www/schedule-nl-ui.js`), the **Natural Schedule Builder** command (`boot.js:3208`) and the `schedule_parse` message (`control.ts:427`, `:1956`).
- ✅ **Next runs preview with timezone** (Grok, Gemini). Iris: `nextRuns` and the cron line with its timezone (`schedule-nl-ui.js:29–30`). `schedule-nl.ts` takes a time zone (`:15`, `:56–59`).
- ✅ **Presets** (ChatGPT tasks). Iris: `SCHEDULE_PRESETS` (`bots-tab-form.js:14`) and `recurrenceFromCron` (`:5`).
- ✅ **Routines panel** (Grok automations). Iris: the **routines** action (`bots-tab.js:713`). Save and delete send `routine_save` and `routine_delete` (`boot.js:441–453`).
- 🟡 **Visual workflow canvas for schedules** (n8n, Zapier, Make). Iris: `showWorkflowCanvasSheet` (`arena-ui.js:29`) draws nodes and saves graphs (`boot.js:3210`). The Run button calls `onRun` (`arena-ui.js:37`, `:61`), but the palette item passes only `onSave`, so Run does nothing. Trigger, condition and branch nodes were not checked.
- 🔲 **Visual cron editor: pick days and times without typing a cron line** (common in scheduler apps). Iris: the builder takes a phrase and shows the resulting cron line (`apps/phone/www/schedule-nl-ui.js:29–30`). No day or time picker was found.
- 🔲 **Calendar view for editing schedules** (Google Calendar-style). Iris: a history list only (`schedule-nl-ui.js:40`). The sheet is titled "Schedule Calendar & Diffs", but no calendar grid was found.
- ✅ **Pause and resume a routine** (Gemini, Grok automations). Iris: each routine has an `enabled` flag (`packages/host/src/triggers/routines.ts:36`, `:52`, `:128`, `:202`).

### C2. Triggers

- ✅ **Time schedules: cron, interval and daily** (all schedulers). Iris: the `schedule` kind (`packages/host/src/triggers/routines.ts:15`), with cron from the parser.
- ✅ **Watch a web page for change** (Perplexity Tasks, Grok). Iris: the `watch` kind (`routines.ts:16`) and `triggers/watch-page.ts`.
- ✅ **GitHub events: pull requests, issues and mentions** (Copilot, Claude Code GitHub). Iris: the `github` kind (`routines.ts:17`) with filters `any`, `pr`, `issue` and `mention` (`routines.ts:72–73`).
- 🟡 **File-change trigger** (Antigravity, Cursor). Iris: `checkFileTriggerChanged` (`schedule-nl.ts:129`) compares a file's modification time. It has no caller and no routine kind.
- 🔲 **Webhook trigger** (Zapier, n8n, Make). Iris: no webhook kind (`routines.ts:15–17`). The doc comment above `checkFileTriggerChanged` (`schedule-nl.ts:128`) mentions webhook or RSS, but the function checks a file only.
- 🔲 **Git push, commit and CI-failure triggers** (GitHub Actions-style). Iris: not in the routine kinds.
- 🔲 **New-email trigger** (Zapier, Gemini). Iris: connectors read on demand (`connectors/google.ts`, `thunderbird.ts`). No mail trigger kind.
- 🟡 **Calendar-event trigger** (Gemini, Grok). Iris: the ICS reader is built (`connectors/ics.ts`), with a blocked live feed (BUILD_PLAN row 6). No calendar kind.
- ✅ **Judge check before the main turn** (Iris-specific cheap gate). Iris: `veniceJudge` (`packages/host/src/triggers/judge.ts:18`). It fails closed, so the main turn does not run (`judge.ts:16`).

### C3. Running and limits

- ✅ **Run limits per routine and per hour** (Grok automations). Iris: five minutes between scheduled runs (`packages/host/src/triggers/limits.ts:6`); 200 runs per routine per hour (`:7`); 300 runs per hour across all routines (`:8`); 20 run records kept per routine (`:10`); 50 routines per bot (`:12`).
- ✅ **No overlapping runs** (Claude Code scheduled tasks, Antigravity). Iris: passes and Run now run one at a time (`packages/host/src/triggers/routine-runner.ts:24–26`).
- ✅ **Missed runs caught up** (Claude Code scheduled tasks, Gemini). Iris: a run missed while the PC was off is caught up within 12 hours (`packages/host/src/schedule-runner.ts:37`, `missedRunDue`).
- ✅ **Retries with backoff on rate limits and server errors** (Grok, Claude Code). Iris: exponential backoff on 429, 500, 502, 503, 504, rate and timeout errors (`p2-schedule-ops.ts:36`), then a fallback cascade (`:8`, `:17`). A retry count per schedule is not a setting.
- 🔲 **Per-schedule retry count and runtime timeout** (Grok, Claude Code scheduled tasks). Iris: backoff and the fallback cascade are fixed in the job runner (`p2-schedule-ops.ts:8–36`). No per-schedule setting was found.
- ✅ **Parallel fan-out with a cap** (Claude Code, Antigravity). Iris: a job runner with a default concurrency of 4 (`p2-schedule-ops.ts:60`, `:79`).
- ✅ **Quiet hours that hold results for a morning digest** (Iris-specific). Iris: `packages/host/src/budget-guard.ts:26–28` (off by default; 23:00 to 07:00 when on). Results are queued during quiet hours (`packages/host/src/control.ts:951–953`, `:993–1018`) and sent as a digest when they end.
- ✅ **Scheduled runs wait for approval** (Iris-specific). Iris: a scheduled run that needs approval is held, not auto-run (`schedule-runner.ts` `holdForApproval`, lines 154 and 212; `onApproval` returns false at 211).
- ✅ **Run now** (all schedulers). Iris: `routine_run_now` (`boot.js:450–453`, handler `control.ts:2674`) and `schedule_run_now` (`boot.js:441–444`, handler `control.ts:2701`).
- 🟡 **Snooze a schedule for an hour** (Gemini, Grok). Iris: the history sheet shows **Snooze 1h** (`schedule-nl-ui.js:48`; the click handler at `:59` calls `onSnooze`), but no caller passes `onSnooze` into `showScheduleHistorySheet`, so the button does nothing.

### C4. History, results and notifications

- ✅ **Run history with a diff against the previous run** (Iris-specific compare). Iris: `showScheduleHistorySheet` lists runs and shows each run's diff or summary (`schedule-nl-ui.js:40–60`). `recordRunHistory` (`schedule-nl.ts:95`) and `computeRunDiff` (`:76`).
- 🟡 **Run status badges: passed, failed, suppressed by no change** (Iris-specific). Iris: the history list shows run text. Status badges were not confirmed.
- ✅ **Notify on: always, only if the output changed, only on errors** (Iris-specific). Iris: the **notifyOn** selector (`bots-tab-form.js:344–346`).
- ✅ **Open the thread from a run** (Iris-specific). Iris: the **open thread** action (`bots-tab.js:310`).
- 🔲 **Apply a run's diff to a repo** (Antigravity, Cursor). Iris: none ("apply diff" is not in `apps/phone/www`).
- 🟡 **Compare any two runs side by side** (Iris-specific). Iris: each run is compared with the one before it. No picker for other runs.
- ✅ **Scheduled results go into the bot's thread** (Iris-specific). Iris: `noteScheduleRunStarted` (`packages/host/src/bot-threads.ts:86`) and `recordScheduleRun` (`packages/host/src/bots-schedules.ts:302`).
- ✅ **Heartbeat check-in** (OpenClaw heartbeat). Iris: a per-bot checklist (`packages/host/src/heartbeat.ts:18`), a prompt built from it (`:37`), and a reply that counts as OK when it says `HEARTBEAT_OK` (`:47`). The loop starts from `control.ts:968`.
- ✅ **Morning digest of queued results** (Iris-specific). Iris: queued items are sent once quiet hours end (`control.ts:1015–1021`).
- ⚠ **Bot health badge in the sidebar** (Iris-specific). Iris: `summarizeBotHealth` was not re-checked in this pass.

### C5. Notifications on the phone and desktop

- 🟡 **Notification action buttons** (Android notification actions, Windows toasts). Iris: Allow, Deny and Disconnect on the link notification (`IrisLinkService.java`, around `:837` and `:902–903`). Open thread, Run now, Snooze, Mute and Apply diff are missing.
- 🔲 **Per-bot notification priority and sound override** (Android notification channels). Iris: quiet hours are global (see C3). No per-bot priority or sound setting was found.
- 🔲 **Mute one schedule** (Android notification channels). Iris: no mute control for schedules in `apps/phone/www`.
- ⚠ **Windows toasts with actions** (Windows notifications). Iris: no toast code was found in `apps/desktop/src-tauri`, but this was not searched exhaustively.


## D. Platform

Compared against Cursor and Claude desktop (tray, updates, hotkeys), ChatGPT and Grok apps (installed web app, notifications, haptics), OpenClaw (self-hosted gateway and channels), Poke, Raycast (system hotkey), Termius and Blink (mobile shell), Tailscale and WireGuard (mesh), and Wake-on-LAN tools.

### D1. Connection, keep-alive and reconnect

- ✅ **Reconnect over a ladder of paths: LAN, tunnel and a sealed fallback address** (OpenClaw gateway, Tailscale-style fallbacks). Iris: the phone keeps the host's current rungs and walks them on the next connect (`apps/phone/www/boot.js:1383–1386`). Rung helpers are in `rung-order.js` and `tunnel-address.js`. The tunnel address is sealed with `secure-channel.js` (`tunnel-address.js:8`).
- ✅ **Android foreground link service with a persistent notification** (Iris keep-alive; competitor apps rely on push). Iris: `IrisLinkService` handles START, STOP, DISCONNECT, APPROVAL and WATCHDOG actions (`apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java:49–55`). Its foreground service types are `dataSync|remoteMessaging` (`AndroidManifest.xml`, around lines 52–55).
- 🟡 **Keep-connected watchdog that restarts the link after a drop** (Build Plan request). Iris: built (`LinkWatchdogReceiver`, `IrisLinkService.java:210`; BUILD_PLAN row 72). The isolated watchdog-only device test is still open, so it is not counted as shipped.
- ✅ **Keep the screen awake while the app is open** (ChatGPT, Grok apps). Iris: `startKeepAwake()` runs at boot (`boot.js:3324`), with helpers in `wake-lock.js:73` and `packages/host/src/keep-awake.ts:76`. A desktop toggle is in the Desktop Permissions sheet (`desktop-permissions.js:8`).
- 🟡 **Wake a sleeping PC with Wake-on-LAN** (Termius, WoL apps). Iris: the host answers `wake_on_lan` by calling `sendWakeOnLan` (`packages/host/src/control.ts:1948–1952`; `mesh-wol.ts:40`). No phone or desktop screen sends `wake_on_lan`, so it is host-only.
- 🟡 **Detect a Tailscale mesh and report its status** (Tailscale, WireGuard). Iris: `detectTailscaleMesh` (`mesh-wol.ts:16`) answers `mesh_status` (`control.ts:1944–1946`). No screen sends `mesh_status`, so it is host-only.
- 🟡 **Connection doctor: latency and TLS checks for each path** (Iris idea from the old list). Iris: the host answers `connection_doctor` (`control.ts:2054–2055`). No screen sends it. `mobile-shell.js:1` names a Connection Doctor helper, but nothing imports that file (see D5).
- 🔲 **Auto-QR pairing with the Android camera** (claimed in the old gap list). Iris: `AndroidManifest.xml` has no CAMERA permission, and no QR decoder was found in `apps/phone/www`.
- 🔲 **Live read-only share link for a running session** (Grok shared chats, Claude share links). Iris: none found. Clients connect to one host, but no link lets another person watch a run.
- 🟡 **Several devices on one host** (Cursor, Grok multi-device). Iris: the phone, tablet and desktop all connect to the same host (`apps/phone/www`). Whether a run streams live to every device at once was not traced.

### D2. Desktop app (Windows Tauri shell)

- ✅ **Tray icon** (Cursor, Claude desktop). Iris: `TrayIconBuilder` in `apps/desktop/src-tauri/src/main.rs:652–682`. The tray menu items were not traced.
- ✅ **One running instance** (Cursor, Grok desktop). Iris: `tauri-plugin-single-instance` (`apps/desktop/src-tauri/Cargo.toml:14`).
- 🟡 **System hotkey that brings Iris forward** (Raycast, PowerToys Run). Iris: Alt+Space is registered on Windows only (`main.rs:100–133`, started at `main.rs:699`). It shows and focuses the main window, then emits `iris-quick-capture` (`main.rs:127`). No file under `apps/` listens for that event.
- 🔲 **Quick capture of selected text, the clipboard or a screenshot** (Raycast AI). Iris: none. The only capture is the event above, and nothing consumes it.
- 🔲 **System hotkey on macOS and Linux** (Raycast, Cursor). Iris: the only hotkey code is `#[cfg(windows)]` (`main.rs:100`).
- 🔲 **Built-in app updater** (Cursor, Claude desktop, Grok desktop). Iris: no updater plugin in `Cargo.toml` or `tauri.conf.json`. The phone's update check is listed under D2 below.
- ✅ **In-app update check** (Cursor, Claude desktop). Iris: `apps/phone/www/update-check.js` (`fetchLatestRelease` at line 29, `createUpdateChecker` at 62, `installUpdate` at 131) with `update-ui.js`. The check is wired into the shared `www` UI.
- 🔲 **Start with Windows** (Cursor, Grok). Iris: no autostart plugin in `Cargo.toml` or `tauri.conf.json`. The installer was not checked.
- 🔲 **Deep links that open a chat or bot** (Cursor, Claude desktop). Iris: no deep-link plugin in `Cargo.toml` or `tauri.conf.json`.
- ✅ **Run only allowlisted helper scripts from the app** (Iris safety rule). Iris: `launch_script` runs only the names in `LAUNCHABLE_SCRIPTS` (`main.rs:135–141`).
- ✅ **Desktop Permissions sheet: notification state, keep-awake and sounds** (Iris). Iris: `apps/phone/www/desktop-permissions.js:3–9`.
- ⚠ **Windows toast notifications with action buttons** (Windows, Cursor). Iris: no toast code was found in `apps/desktop/src-tauri`. Not searched exhaustively.

### D3. Remote access and networking

- ✅ **Sealed tunnel address for a phone off the LAN** (OpenClaw gateway, Tailscale-style reach). Iris: `packages/host/src/tunnel-publish.ts` uses `gh` to store the sealed address in a secret gist (`tunnel-publish.ts:6`). The phone opens it with `secure-channel.js` (`tunnel-address.js:8`). The public address was not re-tested in this pass (see I).
- 🟡 **Zero-config mesh discovery** (Tailscale, WireGuard). Iris: Tailscale detection only (see D1). No automatic pairing over the mesh.
- ⚠ **Remote-access toggle responds at once.** Reported earlier as slow to respond. The current behaviour was not re-tested here.
- ⚠ **Several hosts in one phone** (Termius host list). Iris: not traced.

### D4. Security and privacy

- ✅ **Sealed pairing and tunnel address** (Iris). Iris: `secure-channel.js` is imported by `boot.js:92` (pairing) and `tunnel-address.js:8`.
- ✅ **Lock-screen notifications hide reply text** (Iris privacy rule). Iris: `VISIBILITY_PRIVATE` at `IrisLinkService.java:836`, `:873` and `:899`.
- ✅ **Audit log export as CSV or JSON** (Claude Code, Cursor enterprise audit). Iris: the palette item **Export Audit Log (CSV)** (`boot.js:3209`) sends `audit_export`. The host accepts `csv` or `json` (`packages/host/src/control.ts:433`, handler at `:2000–2006`). The palette offers only CSV.
- 🔲 **App lock with a PIN or biometric** (ChatGPT, banking apps). Iris: no BiometricPrompt or KeyguardManager code in the Android sources.
- 🔲 **Block screenshots and screen recording on sensitive screens** (FLAG_SECURE). Iris: no FLAG_SECURE in the Android sources.
- ⚠ **Encryption at rest for chats, bot memory and keys on the PC** (Cursor local storage). Iris: not traced.
- 🟡 **Bot secrets kept on the host** (Copilot secrets). Iris: host messages only, no screen (see A7).

### D5. Phone UI, input and accessibility

- ✅ **Installable web app** (ChatGPT, Grok, Cursor web). Iris: `apps/phone/www/manifest.webmanifest` and `sw.js` are present.
- ✅ **Cached app shell for opening without the network** (installable PWAs). Iris: `sw.js` precaches the shell (it lists `mobile-shell.js` at line 42). Whether threads can be read offline was not traced.
- ✅ **Autonomy settings sheet** (Iris; heartbeat, channels and memory files, per the old list). Iris: `apps/phone/www/autonomy-sheet.js` is imported by `boot.js:49`. Its contents were not re-checked. The Self-Bench tab is in `apps/phone/www/costs-sheet.js`.
- 🟡 **Command palette (Ctrl+K)** (Cursor, Claude Code). Iris: `command-palette.js:1`, with palette commands in `boot.js:3205–3211`. It runs commands only. It does not search chats, bots or files.
- 🟡 **Haptic per app event** (Grok, ChatGPT). Iris: `haptics.js:4–13` maps send, turn complete, approval, error, stop and select to Android haptic kinds. A scheduled-alert event has no kind of its own.
- 🟡 **Sound chime when a background turn ends** (Iris idea from the old list). Iris: `playChimeProfile` (`command-palette.js:45–46`) plays a WebAudio chime. The desktop Sounds toggle is at `desktop-permissions.js:9`. Per-event sounds were not confirmed.
- ✅ **Model charts zoom with a pinch** (Iris, BUILD_PLAN row 62, device check done). Iris: `chart-zoom.js` and `chart-zoom-math.js`.
- 🟡 **Reduced motion honoured** (accessibility). Iris: `prefers-reduced-motion` appears in `celebrate.js`, `css/live-feed.css` and `css/ux-elements.css`. Other animations were not checked.
- 🟡 **Screen-reader labels** (accessibility). Iris: about 80 `aria-label` attributes across the phone's JavaScript files (a rough count, not an audit).
- ⚠ **Theme picker.** `css/themes.css` is present. The picker that uses it was not traced.
- ⚠ **Back gesture and back stack.** `back-nav.js` is present. Not traced.
- ⚠ **Text size setting.** Not searched.
- ⚠ **Error report sheet.** `error-report.js` and `error-report-ui.js` are present. Whether they are wired to a visible control was not traced.
- 🔲 **Mobile terminal sheet with extra keys** (Termius, Blink). Iris: `apps/phone/www/mobile-shell.js:8` defines `showMobileShellSheet`, but nothing imports it (grep finds no caller). The shell tab is missing from the app. The header of that file describes a Connection Doctor and a mode builder as well.
- 🔲 **Custom mode builder on the phone** (Roo Code). Iris: `showCustomModeBuilderSheet` (`mobile-shell.js:38`) has no caller. See A6.

### D6. Background tasks and jobs

- 🟡 **Background task sheet** (Claude Code tasks, Cursor background agents). Iris: `tasks-sheet.js` lists shell sessions with a Kill control (`boot.js:2124–2127`, `:2433`). The palette item **Background Tasks** sends `tasks_list` (`boot.js:3206`), and the host returns shell rows (`control.ts:1909–1910`). Turns, subagents, schedules, heartbeat and image jobs are not listed.
- ✅ **Phone notice when an image job finishes while the page is hidden** (Iris). Iris: `boot.js:1554` checks `image_done` and `image_recipe_done` when `document.hidden`.
- ✅ **Scheduled jobs run on the PC without the phone open** (Claude Code scheduled tasks, Grok automations). Iris: the host runs schedules (see C3).
- 🔲 **Cancel a background image job from the task sheet.** The task sheet lists shell sessions only.

---

## E. Image generator

Compared against GPT Image (OpenAI), Gemini image models, Midjourney, Ideogram, Recraft, Krea, FLUX (hosted), Leonardo, Grok Imagine, Adobe Firefly, Magnific, InvokeAI and the local tools ComfyUI and Automatic1111. Iris is measured on what a phone screen can reach, with host-only code marked 🟡.

### E1. Engines and models

- ✅ **ComfyUI local engine: text-to-image and image-to-image graphs** (ComfyUI). Iris: `packages/pool/src/image/comfyui.ts` builds the text-to-image graph (`:131`) and the image-to-image graph (`:191`). It sets a sampler preset per checkpoint (`:83`), detects split FLUX checkpoints (`:126`), and loads DualCLIP and VAE (`:169`, `:177`).
- ✅ **Automatic1111 local engine: image-to-image and inpaint** (Automatic1111). Iris: `packages/pool/src/image/a1111.ts:55–72`. Inpaint needs a mask image (`:69`).
- ✅ **OpenAI GPT Image engine** (GPT Image). Iris: `packages/host/src/image-service.ts:104` sets model `gpt-image-1`. The engine is in `packages/pool/src/image/openai-images.ts`.
- ✅ **Venice image models through the native endpoint** (Venice). Iris: `packages/pool/src/image/venice-images.ts:14` documents the endpoint and its safe-mode switch, `:25` lists models, and `:78` moves to the next model when one refuses an image.
- ✅ **Image model ladder with cost and quality notes** (Iris, Artificial Analysis-style notes). Iris: `apps/phone/www/image-ladder-data.js` and `packages/host/src/image-ladder.ts:239`.
- ✅ **Local hardware check and one-tap local setup** (ComfyUI, Automatic1111). Iris: `packages/host/src/image-hardware.ts`, with `image_setup_local` sent from `apps/phone/www/images-tab.js:413`.
- ✅ **FLUX Redux style reference in ComfyUI** (FLUX Redux). Iris: `FLUX_STYLE_MODEL` (`comfyui.ts:220`) and the style file type (`:224`). Both files must be installed (`:219`). The phone's **Match its style** mode (`images-tab-model.js:336–337`) uses the `style` op (`packages/host/src/image-runner.ts:47`).
- 🟡 **Civitai model search** (Civitai, Tensor.art). Iris: search only, host-side (see E5).
- ⏸ **Midjourney** (Midjourney). No public image API was found in search snippets (⚠ from snippets). Parked.
- 🔲 **Gemini image engine** (Gemini image models). Iris: no engine in `packages/pool/src/image` or the host image files.
- 🔲 **Grok Imagine engine** (Grok Imagine). Iris: none.
- 🔲 **Ideogram engine** (Ideogram). Iris: none. Typography routing names GPT Image only (`image-studio-pro.ts:31`).
- 🔲 **Recraft engine** (Recraft). Iris: none.
- 🔲 **Krea engine** (Krea). Iris: none.
- 🔲 **Leonardo engine** (Leonardo). Iris: none.
- 🔲 **Adobe Firefly engine** (Adobe Firefly). Iris: none.
- 🔲 **Hosted FLUX API engine** (FLUX hosted). Iris: none. FLUX appears only in the ComfyUI checkpoint handling (`comfyui.ts:126`, `:220`).

### E2. Generate controls (phone)

- ✅ **Prompt, engine choice and reference picture** (every image tool). Iris: `image_generate` is sent from `apps/phone/www/images-tab.js:451`. A reference picture can be added with `image_reference` (`images-tab.js:477`).
- ✅ **Aspect ratio choices** (Midjourney `--ar`, GPT Image sizes). Iris: `ASPECT_CHOICES` at `images-tab.js:32` and `:160`.
- ✅ **Batch count** (Midjourney grids). Iris: `batchCountFromInput` (`images-tab-model.js:205`).
- ✅ **Negative prompt** (A1111 and ComfyUI). Iris: the Studio drawer holds it (`image-studio-ui.js:13–25`), and it reaches the engine.
- 🟡 **Seed control** (Midjourney `--seed`, ComfyUI). Iris: a seed field, `-1` for random (`image-studio-ui.js:17`). **Vary (same seed)** keeps the seed (`images-gallery-menu.js:6`). Missing: a lock-seed toggle and a reuse-seed-from-gallery picker.
- ✅ **Image-to-image strength slider** (ComfyUI denoise, GPT Image edit). Iris: `images-tab.js:172–173`, range 0.05 to 1.0 with default 0.6 (`comfyui.ts:185`). The slider is hidden for style passes (`images-tab.js:228–229`).
- ✅ **Match a reference's style** (Midjourney `--sref`, Gemini style transfer). Iris: **Match its style** (`images-tab-model.js:336–337`, `referenceRequest` at `:352–355`).
- 🔲 **Sampler, scheduler, CFG and steps controls** (ComfyUI, A1111, Midjourney `--stylize`). Iris: not sent to the engine. The Studio drawer says so (`image-studio-ui.js:9`), and model presets show defaults only (`images-models-model.js:52`).
- 🟡 **Prompt enhancer** (Midjourney, Ideogram, Leonardo). Iris: `enhanceImagePrompt` (`packages/host/src/image-studio-pro.ts:15`) runs only through `studio_pro_action` (`control.ts:2262`), which no screen sends. Host-only.
- 🟡 **Style presets** (Leonardo, Ideogram styles). Iris: `STYLE_PRESETS` (`image-studio-pro.ts:1`, applied at `:18`). No phone chips use them. Host-only.
- 🟡 **Typography routing for quoted text** (Ideogram, GPT Image). Iris: `detectTypographyRoute` (`image-studio-pro.ts:25–31`) recommends GPT Image for quoted text. Host-only.
- 🔲 **Brand colour palette lock** (Recraft). Iris: `brandPalette` adds prompt text only (`image-studio.ts:24`, `:44`). No swatch UI, and no screen sends it.
- 🔲 **Seamless tile mode** (texture tools). Iris: `seamlessTile` adds prompt text only (`image-studio.ts:25`, `:45`). No control.
- 🔲 **ControlNet: pose, depth and edge control** (ComfyUI, A1111). Iris: `controlNet` is declared (`image-studio.ts:21`). No engine reads it.
- 🔲 **Face detailer** (ADetailer, CodeFormer, GFPGAN). Iris: `adetailer` is declared (`image-studio.ts:23`). Nothing reads it.
- 🔲 **Outpaint and uncrop** (Generative Expand, Photoshop-style). Iris: `outpaint` is declared (`image-studio.ts:17`). No engine or screen uses it.
- 🔲 **LoRA picker and weight sliders** (Civitai, ComfyUI). Iris: a `loras` type and `<lora:…>` prompt tags (`image-studio.ts:22`, `:46–47`). No phone control.
- 🔲 **Live preview frames during generation** (ComfyUI previews). Iris: `comfyui.ts` has no preview handling.
- ✅ **Stop a running image job** (every image tool). Iris: the stop control sends `image_stop` (`images-tab.js:464`).
- ✅ **Saved multi-step recipes: list, save, remove and run** (ComfyUI pipelines, Iris-specific). Iris: the phone sends `image_recipe_save` (`images-tab.js:929`), `image_recipe_remove` (`:870`) and `image_recipe_run` (`:499`). The host handles them in `packages/host/src/image-service.ts:171–174` (types), `:287` (store) and `:413–448` (run, one step at a time).
- ✅ **Cost plan before a batch run** (Iris-specific). Iris: the phone sends `image_measure` (`images-tab.js:517`). The host answers with `image_measure_plan` (`image-service.ts:791–796`), with an optional spend cap (`capUsd`, `:169`).

### E3. Edit tools

- ✅ **Upscale ×2 and ×4 from the gallery menu** (Magnific, Topaz, GPT Image upscale). Iris: `images-gallery-menu.js:8–9`. The host runs the `upscale` op (`image-runner.ts:47`).
- ✅ **Vary with the same seed** (Midjourney V1–V4, variations). Iris: `images-gallery-menu.js:6`, `varyRequest` at `:38–48`.
- ✅ **Retry and Edit prompt** (every image tool). Iris: `images-gallery-menu.js:4–5`.
- ✅ **Use a gallery image as a reference** (GPT Image edit, Gemini). Iris: `images-gallery-menu.js:7`, `referenceFromReceipt` at `:31`.
- 🟡 **Inpaint with a painted mask** (A1111, Photoshop generative fill, GPT Image edit). Iris: the A1111 engine supports it (`a1111.ts:55–72`). The phone cannot paint a mask: `images-tab-model.js:171` says "Inpaint is left out: it needs a mask, and the phone cannot paint one yet." Old row 111 was wrong about mask painting.
- 🔲 **2×2 grid with U1–U4 and V1–V4 buttons** (Midjourney). Iris: batches make several images (`images-tab-model.js:205`), but no grid picker and no per-tile upscale or vary buttons were found.
- 🔲 **Object eraser** (Magic Remove, Photoshop). Iris: none. It depends on mask painting above.
- 🔲 **Background removal to a transparent PNG** (rembg, BiRefNet). Iris: `removeBackgroundLocal` (`packages/host/src/image-studio.ts:86`) calls a local Python rembg. No caller in the host, and `removeBg` is declared at `:18` without a reader.
- 🟡 **Conversational multi-turn edits** ("make the jacket red", GPT Image, Gemini). Iris: chained edits are manual, through **Use as reference** (`images-gallery-menu.js:7`). There is no edit thread.
- 🔲 **Live sketch to image** (Krea real-time). Iris: `openLiveSketchLayerCanvas` (`apps/phone/www/image-studio-canvas.js:8`) has no caller.
- 🔲 **Infinite layer canvas with masks and regional prompts** (InvokeAI). Iris: `image-studio-canvas.js:9` starts a single base layer. No caller.
- 🔲 **Creative detail upscaler with creativity, HDR and resemblance sliders** (Magnific). Iris: `showCreativeUpscaleSheet` (`image-studio-canvas.js:58–66`) has no caller. The host payload `buildCreativeUpscalePayload` (`image-studio-pro.ts:35`) runs only through `studio_pro_action`, which no screen sends.
- 🔲 **Character and face identity lock** (Midjourney `--cref`, PuLID, InstantID). Iris: no identity engine. FLUX Redux is a style reference, not an identity model (E1).

### E4. Video and audio

- 🔲 **Image to short video** (Grok Imagine, Runway, Luma, Kling). Iris: `buildVideoMotionConfig` (`image-studio-pro.ts:50`) returns a config. No video engine and no screen.
- 🔲 **Motion brush, camera presets and lip-sync** (Runway, Kling, Luma). Iris: none.
- 🔲 **Voice cloning** (ElevenLabs). Iris: `buildAudioGenSpec` (`image-studio-pro.ts:95`) returns a spec, reached through `studio_pro_action` (`control.ts:2293`), which no screen sends. No audio engine.
- 🔲 **Music and sound-effect generation** (Suno, ElevenLabs). Iris: none.

### E5. Files, metadata and model sources

- ✅ **Save an image to the device** (every image tool). Iris: "Save…" is the first gallery action (`images-gallery-menu.js:3`). The download name is made safe (`images-gallery-menu.js:50`).
- 🔲 **Load settings from an image's metadata** (PNG info, ComfyUI). Iris: `readPngMetadata` (`image-studio.ts:64`) has no caller outside tests.
- 🔲 **Copy all of an image's settings into the composer.** Iris: none.
- 🔲 **Vector export to SVG** (Recraft vectorise). Iris: `exportSvgVector` (`image-studio.ts:132`) is used only by tests.
- 🟡 **ComfyUI workflow JSON import** (ComfyUI). Iris: `validateComfyWorkflowJson` (`image-studio.ts:111`) runs through `workflow_import_comfy` (`packages/host/src/control.ts:437`, handler at `:2028–2032`), which no screen sends. Host-only.
- 🔲 **Bind imported workflow inputs to UI controls** (ComfyUI, Iris old row 138). Iris: none.
- 🟡 **Civitai model search** (Civitai). Iris: `searchCivitaiModels` (`image-studio-pro.ts:68`) runs through `civitai_search` (`control.ts:2262`), which no screen sends. Host-only.
- 🔲 **One-click Civitai download into ComfyUI's models folder.** Iris: none.
- 🔲 **Gallery favourites.** Iris: no favourite control found in the images files.
- 🔲 **Gallery tags, folders and collections.** Iris: no tag or folder code found in the images files.
- ⚠ **Export selected images as a ZIP.** Not searched.
- ⚠ **Cost recorded per image in the cost ledger.** Not traced to the gallery item.

### E6. Gallery and comparison

- ✅ **Gallery swipe between images** (Google Photos, Midjourney gallery). Iris: `swipeStep` (`images-gallery-menu.js:111`).
- ✅ **Bulk select and delete with a confirmation sheet** (Google Photos). Iris: `bulkDeleteHtml` (`images-gallery-menu.js:117`), `image_delete` sent from `images-tab.js:308`. BUILD_PLAN row 61, implemented.
- 🟡 **Gallery search** (Midjourney, Civitai). Iris: a search box (`images-tab.js:190`, `:277`) that searches prompt text. Filters by model, engine or date were not traced.
- 🔲 **Before-and-after compare with a drag slider** (Topaz, Photoshop, Magnific). Iris: `showSplitCompareSheet` (`apps/phone/www/image-studio-ui.js:28`, slider at `:38`) has no caller.
- ⚠ **Full-size image preview.** `image-preview.js` is present. Whether the gallery opens it was not traced.

### E7. Chat and bot image generation

- ✅ **Bots generate images through a tool** (ChatGPT images, Grok Imagine). Iris: `generate_image` (`packages/host/src/bot-tool-defs.ts:56`), dispatched at `packages/host/src/pool-runtime.ts:1125`.
- ✅ **Bot images open in a preview from the thread** (ChatGPT images). Iris: the **img** action (`apps/phone/www/bots-tab.js:909–911`).
- 🔲 **Progress preview frames in the image or bot card** (ChatGPT, Gemini). Iris: none (see E2).
- 🔲 **Chat-style image edits with history** (GPT Image, Gemini). Iris: none. See E3.


## F. Skills to add to Iris

Ranked by how much each one would change what Iris can do. Each entry says what the skill teaches Iris, where it plugs in, and what code is still missing. Iris loads skills from `~/.iris/skills`, `<repo>/.agents/skills` and `<repo>/.cursor/skills` (`packages/host/src/skill-loader.ts:33–35`). It does not load `<repo>/.claude/skills`, and this repo has at least 20 folders there, so they are not available to Iris now.

The environment skills named below (pptx, docx, pdf, xlsx, dataviz, deep-research) were not read for licence terms. Each Iris skill should be written fresh from what the tools do. No text is copied.

1. **pptx: read and build decks.** Plugs in at `create_document` (`packages/host/src/bot-tool-defs.ts:33`, renderer `render-pptx.ts`). Missing: a PPTX reader in `pool-doc-inspect.ts`, which reads PDF, DOCX and XLSX only. The skill would cover outline, speaker notes and a render check before delivery.
2. **pdf: read, fill, merge, split and OCR.** Plugs in at `pool-doc-inspect.ts:10–74` (reader) and `render-pdf.ts` (writer). Missing: form filling, merge and split, and OCR for scanned PDFs (none found).
3. **xlsx: edit existing workbooks.** Plugs in at `render-xlsx.ts` (writer) and the XLSX reader in `pool-doc-inspect.ts`. Missing: edit in place, keeping formulas and recalculating them.
4. **docx: edit with tracked changes and comments.** Plugs in at `render-docx.ts` (writer) and the DOCX reader. Missing: in-place edit and tracked changes.
5. **dataviz: chart choice and palette rules.** Plugs in at `chart-svg.ts` and `chart-pie.ts`, and at the inline charts in `bots-thread-html.js:5–8`. The skill would set the chart type by the question asked, use an accessible palette, and label values.
6. **verify-ui: screenshot, console errors and a check against the request, after each frontend edit.** Plugs in at `pool-verify.ts:7` (picks the scoped check) and `browser_action` `verify_ui` (`pool-browser.ts:110`, `:117`). Missing: an automatic run after web edits (see A8).
7. **local-models: point Iris at Ollama or LM Studio.** Plugs in at `pool-models.ts` and `tier-shift.ts:4–5`. This repo already has a `local-models` skill in `.claude/skills` and `.cursor/skills`. Port it into `~/.iris/skills` so Iris can load it.
8. **deep-research: plan, search, cross-check and cite.** Plugs in at the research profile (`bot-profiles.ts:34`), citation checking (`bot-citations.ts:7`) and the `deep_research_plan` message (`control.ts:2017–2018`, which no phone screen sends). Extend the existing `deep-researcher` starter skill rather than adding a second one.
9. **pr-steward: watch a pull request and handle CI and review feedback.** Plugs in at the GitHub routine kind (`triggers/routines.ts:17`) and `gh pr create` (`pool-atomic.ts:130`). Missing: replies to review comments (see A5).
10. **routine-builder: turn a request into a tested schedule.** Plugs in at `parseNaturalSchedule` (`schedule-nl.ts:13`) and `routine_save` (`boot.js:441–453`). Adds a dry run before a routine is saved.
11. **simplify: review changed code for reuse and cost, then apply fixes.** Plugs in at `spawn_subagents` (`pool-tools.ts:623`) with `pool-verify.ts` to confirm the result. Iris has no quality-only pass.
12. **explain-usage: where the tokens and money went, in plain words.** Plugs in at `cost-breakdown.ts`, `cost-breakdown-html.js` and `costs-sheet.js`.
13. **consolidate-memory: merge duplicates, fix stale facts and prune.** Plugs in at `save_memory` (`pool-tools.ts:676`), the host memory messages (`control-bot-extras.ts:63–65`) and the stores `repo-memory.ts` and `bot-memory.ts`. Missing: a phone memory screen (see A6).
14. **skill-creator: write a skill, test that it triggers, then tune it.** Plugs in at `save_skill` (`pool-tools.ts:788`) and `skill-loader.ts:86–98`.
15. **browser-task: fill a form, extract data and hand a login to the user.** Plugs in at `browser_action` (`pool-tools.ts:753`) and the takeover wait (`pool-browser.ts:54`).
16. **workspace-docs: read and write Google Docs, Sheets and Slides.** Plugs in at `packages/host/src/connectors/google.ts`, which reads mail and calendar today. Missing: the Docs, Sheets and Slides write path, and its approval rules.
17. **computer-use (later).** `device_action` (`pool-tools.ts:805`) covers clipboard reads, opening a URL and notifications only. Needs host support for screenshots and clicks before a skill can use it.

Already in the starter set (`packages/host/src/starter-skills.ts`): `code-reviewer`, `security-auditor`, `deep-researcher`, `daily-digest` and `doc-writer`. Extend these instead of adding duplicates.

---

## G. Cloud features left out (not scored)

As agreed, these run on a vendor's servers and are not scored against Iris:

- Claude Code cloud scheduled tasks and cloud sessions.
- GitHub Copilot cloud agent.
- Google Antigravity remote agents.
- Cursor cloud agents.
- Devin.
- Google Jules.
- Grok automations that run in the cloud.
- OpenAI Codex cloud tasks.
- Manus cloud computer.
- BUILD_PLAN row 70 (auto cloud route).

Iris has a cloud coding hook (`interruptActiveCloudCoding`, `packages/host/src/control.ts:1802`). It is not scored.

---

## H. Old ✅ marks that changed

The earlier version of this file marked 100 rows ✅. Each one was checked in this session. The "Now" column gives the status in this list. Line numbers in the first column are rows in the old file (`git show HEAD:GAP_LIST.md`).

Totals: 100 old ✅ marks checked. 17 stay ✅. 83 change: 56 to 🟡 Partial, 25 to 🔲 Missing, 2 to ⚠ Unverified.

| Old line | Item | Old | Now | Why |
|---|---|---|---|---|
| 14 | True LSP / language server integration | ✅ | 🟡 | Hover, go-to-definition and rename exist for TypeScript and JavaScript only (`pool-lsp.ts:10`, `:62`). No code actions. No Python, Rust or Go server. |
| 15 | AST-aware edits and multi-file atomic transactions | ✅ | 🟡 | Cross-file atomic edits with rollback exist (`pool-atomic.ts:44`). AST-aware edits do not. |
| 16 | Line-number range replacement | ✅ | ✅ | `editFileLineRange` (`pool-atomic.ts:20`). |
| 17 | Notebook cell editing and execution | ✅ | 🟡 | Cell read, edit, add and delete exist (`pool-notebook.ts:5`). No execution or kernel. |
| 18 | Read-before-edit and stale-read detection | ✅ | ✅ | Stale-file guard (`pool-rules.ts:74–113`, applied at `pool-runtime.ts:874–880`). Compares modification time. |
| 19 | Binary, PDF and spreadsheet inspection | ✅ | 🟡 | PDF, DOCX and XLSX are read (`pool-doc-inspect.ts:10–74`). PPTX and image diff are not. |
| 22 | Persistent interactive shell sessions | ✅ | ✅ | `pool-shells.ts:24–92`, `shell_session` (`pool-tools.ts:822`). |
| 23 | Command risk classifier and allow/deny rules | ✅ | ✅ | `evaluateCommandPolicy` (`pool-policy.ts:20`) and `.iris/permissions.json` (`:30–36`). |
| 24 | Live streaming terminal output in chat cards | ✅ | ⚠ | The host has an output callback (`pool-runtime.ts:1260`). No control message or phone code names output chunks. |
| 27 | Interactive plan approval gate (Proceed) | ✅ | 🟡 | Proceed and Run Step exist (`plan-mode.js:116–117`). No comments on plan sections. |
| 28 | Codebase rules and glob-scoped instructions | ✅ | 🟡 | Glob-scoped `.mdc` rules load (`pool-rules.ts:41–63`, `pool-context.ts:89`). `.claude/rules` is not read. |
| 29 | Visual diff review and hunk accept or reject in chat | ✅ | 🟡 | Accept and reject hunk buttons exist (`chat-ui.js:126`, `boot.js:3253`, `:3311–3314`). Partial staging not confirmed. |
| 30 | Live subagent tree and per-worker drilldown | ✅ | 🟡 | A live view of agent events exists (`live-edit-ui.js`). Per-worker cards with model, spend and worktree diff not found. |
| 31 | Browser verification loop after UI edits | ✅ | 🟡 | `verify_ui` runs only when the model calls it (`pool-browser.ts:110`, `:117`). No automatic run after frontend edits. |
| 32 | Per-message revert checkpoints | ✅ | 🟡 | Turn-level revert exists (`checkpoints.ts:46–97`). Per-message checkpoints do not. |
| 33 | Git commit, PR and branch helpers | ✅ | ✅ | `runGitHelper` with `commit`, `create_pr` and `conflicts` (`pool-atomic.ts:100–130`). |
| 34 | Hooks (PreToolUse, PostToolUse, Stop) | ✅ | 🟡 | Pre and post hooks run on the command path only (`pool-runtime.ts:1237`, `:1272`). `Stop` is declared and never run. |
| 41 | Native Mermaid diagram rendering | ✅ | ✅ | `rich-markdown.js:303`. |
| 42 | LaTeX and math rendering | ✅ | ✅ | `rich-markdown.js:40`, inline `:106`, block `:292`. |
| 43 | Sandboxed artifact side pane with versions | ✅ | 🟡 | A side pane exists (`artifact-pane.js`, `boot.js:3298–3308`). Version history and sandboxing not confirmed. |
| 44 | Code block copy buttons | ✅ | ✅ | `[data-copy-code]` handler (`boot.js:3187`). |
| 45 | Follow-up action chips under every reply | ✅ | 🟡 | Four chips in the coding chat (`chat-ux.js:8–13`). None in bot threads. |
| 46 | Rich document export from chat | ✅ | 🟡 | Bots create PPTX, PDF, DOCX, XLSX, CSV and more (`bot-tool-defs.ts:33`). No export control on any reply. |
| 49 | Message editing and branching | ✅ | 🟡 | Edit and resend in the coding chat (`boot.js:3271–3276`). Branching is there too (`branch-chat.js`). Bot threads have neither. |
| 50 | Regenerate and retry with another model | ✅ | 🟡 | Regen in the coding chat (`chat-ui.js:321`). No model switch. None in bot threads. |
| 51 | Full-text search across threads and code chats | ✅ | 🟡 | Search All Threads opens a search sheet (`boot.js:3207`, `:806–813`, `:1955–1957`). Match depth not traced. |
| 52 | Live duplex voice with barge-in | ✅ | 🟡 | Turn-based voice overlay (`bots-tab.js:891–901`). Barge-in not confirmed. |
| 53 | Audio, video, PDF and CSV attachments in chat | ✅ | 🟡 | Photos attach (`bots-tab.js:943`). PDF, CSV, audio and video do not. |
| 54 | Prompt library with variables | ✅ | 🟡 | Bot templates exist (`bots-tab-form.js:77`, `bots-tab.js:695–696`). Variables not found (see B3). |
| 55 | Streaming Markdown without flicker | ✅ | 🟡 | The typewriter reveal is in the Live view only (`agent-stream.js:7`, `stream-reveal.js:8`). Bot streaming not traced. |
| 56 | Deep Research multi-minute mode | ✅ | 🟡 | Research profile with web tools (`bot-profiles.ts:34`). A plan builder exists, but no phone screen sends it (`control.ts:2017–2018`). |
| 63 | Natural-language schedule builder and visual cron editor | ✅ | 🟡 | Phrase builder with cron line, timezone and next runs (`schedule-nl.ts:13`, `schedule-nl-ui.js:29–30`). No visual cron picker. |
| 64 | Event-driven triggers | ✅ | 🟡 | Watch, GitHub and time kinds (`triggers/routines.ts:15–17`). No webhook. The file trigger has no caller (`schedule-nl.ts:129`). |
| 68 | Run-history timeline and compare with previous run | ✅ | 🟡 | History with diffs (`schedule-nl-ui.js:40–60`, `schedule-nl.ts:76`). No status badges. No comparison of arbitrary runs. |
| 69 | Per-schedule retry, backoff and fallback | ✅ | 🟡 | Backoff and fallback models exist (`p2-schedule-ops.ts:8–36`). No per-schedule retry count or timeout. |
| 70 | Interactive schedule controls for OpenClaw features | ✅ | 🟡 | Profile and notify-on selectors exist (`bots-tab-form.js:327–346`). Other sub-items not checked. |
| 74 | Profile and notify-on selectors | ✅ | ✅ | `bots-tab-form.js:327–331`, `:344–346`. |
| 77 | Actionable notifications (Open, Run now, Apply, Snooze, Mute) | ✅ | 🟡 | Allow, Deny and Disconnect only (`IrisLinkService.java:837`, `:902–903`). |
| 78 | Quiet hours and per-bot priority and sound | ✅ | 🟡 | Global quiet hours with a digest (`budget-guard.ts:26–28`, `control.ts:951–1021`). No per-bot priority or sound. |
| 79 | Bot health badge in the sidebar | ✅ | ✅ | `bot-health.ts`, `botHealthTag` in `bots-tab.js`. |
| 86 | GitHub and GitLab: auto-PR, review comments, issue to PR | ✅ | 🟡 | GitHub routines and `gh pr create` exist (`triggers/routines.ts:17`, `pool-atomic.ts:130`). Review replies not found. No GitLab. |
| 87 | Parallel tasks across repositories | ✅ | 🟡 | Subagents run in worktrees (`pool-runtime.ts:1325–1351`). A chat holds one locked repo. |
| 88 | Live shared session link and multi-device sync | ✅ | 🟡 | No share link. Several devices connect to one host. |
| 90 | Background task manager sheet | ✅ | 🟡 | Lists shell sessions only, with Kill (`tasks-sheet.js`, `control.ts:1909–1910`). |
| 96 | UI panels for new host capabilities | ✅ | ✅ | Autonomy sheet imported (`boot.js:49`). Self-Bench tab in `costs-sheet.js`. |
| 97 | Onboarding and pairing diagnostics | ✅ | 🟡 | Connection doctor is host-only (`control.ts:2054–2055`). No QR scan: no CAMERA permission. |
| 99 | Audit log export | ✅ | ✅ | CSV in the palette (`boot.js:3209`). CSV and JSON on the host (`control.ts:433`, `:2000–2006`). |
| 100 | Ctrl+K palette as a quick switcher | ✅ | 🟡 | Commands only (`command-palette.js:1`, `boot.js:3205–3211`). No chats, bots or files. |
| 101 | Plugin and extension packaging | ✅ | 🟡 | Pack and list only (`p2-platform.ts:77`, `:86`). No install or enable. |
| 110 | Image-to-image with denoise slider | ✅ | ✅ | Strength slider from 0.05 to 1.0 (`images-tab.js:172–173`). The old text said 0.1 to 0.95. |
| 111 | Mask painting and inpainting | ✅ | 🟡 | A1111 inpaint exists (`a1111.ts:55–72`). The phone cannot paint a mask (`images-tab-model.js:171`). |
| 112 | Outpainting and uncrop | ✅ | 🔲 | Declared as a type only (`image-studio.ts:17`). No engine or screen. |
| 113 | Conversational multi-turn image editing | ✅ | 🟡 | Edits chain only by hand, through Use as reference (`images-gallery-menu.js:7`). |
| 114 | Background removal | ✅ | 🔲 | `removeBackgroundLocal` has no caller (`image-studio.ts:86`). |
| 115 | Object eraser | ✅ | 🔲 | Needs mask painting, which the phone lacks. |
| 118 | Reference, IP-Adapter and style reference | ✅ | 🟡 | Style pass and FLUX Redux style exist (`images-tab-model.js:336–337`, `comfyui.ts:220`). No IP-Adapter. |
| 119 | Character consistency | ✅ | 🔲 | No identity engine. |
| 120 | ControlNet | ✅ | 🔲 | Declared as a type only (`image-studio.ts:21`). |
| 121 | LoRA picker and weight sliders | ✅ | 🔲 | A type and prompt tags only (`image-studio.ts:22`, `:46–47`). No phone control. |
| 122 | Negative prompt field | ✅ | ✅ | `image-studio-ui.js:13–25`. |
| 123 | Seed control | ✅ | 🟡 | Seed field (`image-studio-ui.js:17`). No lock or reuse-from-gallery. |
| 124 | Sampler, scheduler and CFG controls | ✅ | 🔲 | Not sent to the engine (`image-studio-ui.js:9`). |
| 125 | Aspect ratio quick choices | ✅ | ✅ | `ASPECT_CHOICES` (`images-tab.js:32`, `:160`). The pill style was not checked. |
| 128 | Prompt enhancer and style presets | ✅ | 🟡 | Host-only (`image-studio-pro.ts:1`, `:15`). |
| 129 | Typography routing for quoted text | ✅ | 🟡 | Host-only (`image-studio-pro.ts:25–31`). |
| 130 | Face restoration and detailers | ✅ | 🔲 | `adetailer` declared (`image-studio.ts:23`). Nothing reads it. |
| 131 | Tile and seamless pattern | ✅ | 🔲 | Prompt text only (`image-studio.ts:25`, `:45`). No control. |
| 132 | Multi-image grid and U/V buttons | ✅ | 🟡 | Batch count and Vary exist (`images-tab-model.js:205`, `images-gallery-menu.js:6`). No grid or U/V buttons. |
| 135 | Gallery search, tags, favourites and folders | ✅ | 🟡 | Search and bulk delete exist. No tags, favourites or folders. |
| 136 | Metadata inspector and load settings from image | ✅ | 🔲 | `readPngMetadata` has no caller outside tests (`image-studio.ts:64`). |
| 137 | Before-and-after split slider | ✅ | 🔲 | `showSplitCompareSheet` has no caller (`image-studio-ui.js:28`). |
| 138 | ComfyUI workflow import and parameter binding | ✅ | 🟡 | Validation is host-only (`image-studio.ts:111`, `control.ts:2028–2032`). No binding to controls. |
| 139 | Image-to-video | ✅ | 🔲 | A config only (`image-studio-pro.ts:50`). |
| 140 | SVG vector export | ✅ | 🔲 | Used only by tests (`image-studio.ts:132`). |
| 141 | Live step-by-step latent preview | ✅ | 🔲 | No preview frames in `comfyui.ts`. |
| 147 | Tree-sitter PageRank repo map | ✅ | 🟡 | PageRank map exists (`pool-repomap.ts:77`). TypeScript only (`:20`). |
| 148 | Real-time IDE flow awareness | ✅ | ⚠ | No editor extension found in the package folders. Not searched further. |
| 149 | Per-step workspace checkpoints | ✅ | 🔲 | Checkpoints are per turn (`checkpoints.ts:46`). |
| 150 | Browser console and network capture | ✅ | ✅ | Errors capped at 40 (`pool-browser.ts:40`, `:69–78`). |
| 151 | Human takeover mid-turn | ✅ | ✅ | `waitForHumanTakeover` (`pool-browser.ts:54`). |
| 152 | Auto-commit per verified edit and undo | ✅ | 🟡 | Undo exists (`pool-atomic.ts:165`). Auto-commit has no production caller (`:142`). |
| 153 | Custom mode builder | ✅ | 🔲 | `showCustomModeBuilderSheet` has no caller (`mobile-shell.js:38`). |
| 161 | Search focus modes | ✅ | 🟡 | Web on or off per bot only (`bots-tab-form.js:325`). |
| 162 | Local RAG knowledge bases | ✅ | 🔲 | Lexical search over repo files only (`pool-semantic.ts:74`). |
| 163 | Source binders and audio overview | ✅ | 🔲 | No source binder. No audio briefing. |
| 164 | Multi-model arena with votes | ✅ | 🟡 | Arena sheet and `arena_vote` (`boot.js:3211`, `control.ts:1969–1970`). Run path not traced. |
| 165 | Global hotkey and capture | ✅ | 🟡 | Alt+Space shows the window (`main.rs:100–133`). No capture. |
| 166 | Node-based automation canvas | ✅ | 🟡 | Canvas draws and saves (`arena-ui.js:29`). Run has no handler (`boot.js:3210`). |
| 167 | Related follow-up question chips | ✅ | 🟡 | Four fixed chips in the coding chat (`chat-ux.js:8–13`). Not generated questions. |
| 173 | Zero-config mesh networking | ✅ | 🟡 | Tailscale detection, host-only (`mesh-wol.ts:16`). |
| 174 | Wake-on-LAN | ✅ | 🟡 | Host-only (`control.ts:1944–1952`). |
| 175 | Mobile SSH and shell tab | ✅ | 🔲 | `showMobileShellSheet` has no caller (`mobile-shell.js:8`). |
| 176 | Haptic and audio chime profiles | ✅ | 🟡 | Haptic per event (`haptics.js:4–13`). Chime helper (`command-palette.js:45–46`). No per-event sound. |
| 182 | Live sketch-to-image canvas | ✅ | 🔲 | `openLiveSketchLayerCanvas` has no caller (`image-studio-canvas.js:8`). |
| 183 | Creative detail-injection upscaler | ✅ | 🔲 | Sheet has no caller (`image-studio-canvas.js:58–66`). |
| 184 | Brand colour palette locking | ✅ | 🔲 | Prompt text only (`image-studio.ts:24`, `:44`). |
| 185 | Infinite unified layer canvas | ✅ | 🔲 | One base layer. No caller (`image-studio-canvas.js:9`). |
| 186 | In-app model and LoRA browser | ✅ | 🟡 | Civitai search, host-only (`image-studio-pro.ts:68`). No download. |
| 187 | Audio, voice cloning and music | ✅ | 🔲 | Spec only (`image-studio-pro.ts:95`). |
| 188 | Video lip-sync, motion brush and camera controls | ✅ | 🔲 | Nothing built. |

---

## I. Verification notes and limits

- **No build, test or device run** was done for this list. It reads the code and reports what it does. It does not show that any feature works on a device.
- **Line numbers.** Each cited line was checked by a grep or a file read in this pass, or came from an earlier read in this session. Lines were not all re-read after the final edit, so expect small drift.
- **"Not found"** means a search of the named folders found no match. It does not prove the feature is absent everywhere.
- **Competitor features** come from web search snippets, vendor pages and third-party summaries. Rows that rest on snippets carry ⚠ or ⏸. The Claude Code docs fetch was stopped before it returned, so Claude Code rows rest on snippets.
- **Competitor command names** were not verified. Where an earlier draft named one, the name was dropped.
- **BUILD_PLAN.** This pass did not map every row of the board to a gap row. Rows are cited by number only where a gap depends on them. The Sync Rule applies to `[P0]`–`[P3]` rows marked done. Rows marked built or implemented, such as row 61 and row 72, are not done, so they do not by themselves change a ✅ here.
- **Untracked files.** Some files exist on disk but are not tracked by git, for example `chart-zoom.js`, `images-prompt-tools.js`, `pool-spend-day.ts` and `cost-breakdown.ts`. They are counted, because the app loads them from disk.
- **Cross-session defect.** A transcript from another Iris session, mirrored into this one, reports that the News Bot kept trying Cursor after Cursor returned "Add a payment method to continue". It reports a billing-wall check added to `bot-cli-fallback.ts` and a host restart. Not verified here. This pass changed and restarted nothing.
- **Cloud features** are not scored (section G). The cloud coding hook in the host is not scored either.
- **Not re-tested:** the remote-access toggle, pairing, the connection doctor and the Tailscale and Wake-on-LAN paths.
- **Skill licences.** The environment skills were not read for their licence terms. No text is copied. Section F describes each skill by what it does.
- **Pending from earlier work, not part of this request:** the sub-second follow-up for the host pairing stall; the versionCode decision for the release loop; a check of the cloudflared public address; the timeout-path device test; and the isolated watchdog-only test (BUILD_PLAN row 72).
- **Nothing committed or pushed.** Only `GAP_LIST.md` changes in this repository.
