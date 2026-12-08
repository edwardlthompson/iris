# Iris Comprehensive Feature & Parity Gap List

> Exhaustive comparison of **Iris** (Code Bot, Chat Bot, Schedule Bot, Cloud/Background Agents, Platform UX, and Image Generator) against **Cursor** (Agent + Background/Cloud Agents), **Claude Code** (CLI + Remote/Cloud + Hooks + Plugins), **Antigravity** (IDE + Subagents + Swarms + Workflows + Browser Subagent + Generative UI + Artifacts), **Grok** (Grok Chat + Grok Tasks + Imagine), **OpenClaw**, and commercial **Image Generators** (Midjourney, OpenAI GPT Image, Flux/BFL, Ideogram, Leonardo.ai, Adobe Firefly, ComfyUI).

Status legend: `🔲 Missing` · `🟡 Partial (backend/basic version exists)` · `✅ Shipped` · `❌ Won't Build (out of scope for local-first Iris)`

> **Sync Rule:** Whenever a `[P0]`–`[P3]` row in [BUILD_PLAN.md](BUILD_PLAN.md) is marked `✅ done`, mark the corresponding item(s) `✅` in this file.

---

## 1. Code Bot Gaps (vs Cursor Agent, Claude Code, Antigravity)

### 1.1 Code Intelligence & Editing Precision
- ✅ **True LSP / Compiler Language Server Integration (`tsserver` / `pyright` / `rust-analyzer`):** Iris has regex `grep_search`, word-boundary `find_references`, `get_outline`, and `tsc --noEmit` post-edit checks, but lacks live LSP `hover` (type signatures/docstrings), `go_to_definition` across `node_modules`/monorepo workspace packages, `rename_symbol` (semantic whole-workspace rename), and `code_actions` (auto-import, quick fixes).
- ✅ **AST-Aware Structural Edits & Multi-File Atomic Transactions:** `edit_file` supports multi-hunk edits per file, but lacks cross-file atomic transactions (rollback all files if 1 file fails) and AST-aware edits.
- ✅ **Line-Number Range Replacement Mode in `edit_file`:** Adding optional `startLine` / `endLine` targeting when a short snippet repeats multiple times in a file (e.g., CSS rules or repeated JSX/HTML blocks).
- ✅ **Notebook (`.ipynb`) Cell-Aware Editing & Execution:** Native cell reading/editing/output inspection for Jupyter notebooks (Claude Code & Cursor support `.ipynb` cell-level diffs).
- ✅ **Read-Before-Edit Enforcement & Stale-Read Detection:** Warn/reject blind `write_file` overwrites on existing files that haven't been read or whose mtime/hash changed since `read_file` (external edits by user/linter).
- ✅ **Binary / PDF / Spreadsheet Inspection Tools for Code Bot:** Code bot `read_file` is text-only; lacks PDF page reading, DOCX/XLSX inspection, and image-diff comparison tools that Antigravity/Claude Code provide.

### 1.2 Terminal, Execution & Environment Control
- ✅ **Persistent Interactive PTY / Shell Sessions (`shell_session`):** Added `start`, `read`, `send_input`, `kill`, and `list` background shell sessions in `pool-shells.ts`.
- ✅ **Command Risk Classifier & Per-Command Allow/Deny Rules:** Added `evaluateCommandPolicy` (hard-deny list + `.iris/permissions.json` rules) in `pool-policy.ts`.
- ✅ **Live Streaming Terminal Output in Chat Cards:** `propose_command` buffers output until completion rather than streaming stdout/stderr chunks live into the terminal card while long builds/tests run.

### 1.3 Planning, Verification & Multi-Agent Orchestration
- ✅ **Interactive Plan Approval Gate ("Proceed" / Edit Plan Before Execution):** Antigravity & Cursor Plan Mode render structured plan artifacts with a **Proceed** button and inline comments before executing; Iris `plan-mode.js` saves to `BUILD_PLAN.md` but lacks inline comment/feedback threads on plan sections.
- ✅ **Codebase Rules & Scoped Glob Instructions (`.cursor/rules/*.mdc` / `.claude/rules/`):** `AGENTS.md` is loaded as a 2,400-char excerpt; missing glob-scoped rule injection (`apps/phone/**` injects phone UI rules automatically only when touching phone files).
- ✅ **Visual Diff Review & Partial Hunk Staging Inside Chat:** `chat-ui.js` has clickable file links, and `diff-deck.js` exists, but per-edit inline syntax-highlighted diff hunks (`+`/`-` lines) inside the live chat stream (with 1-tap `Accept Hunk` / `Reject Hunk`) are missing.
- ✅ **Live Subagent Tree & Per-Worker Drilldown UI:** `spawn_subagents` emits notes, but lacks collapsible per-worker cards showing each worker's model, live tool stream, token spend, and isolated worktree diff.
- ✅ **Real-Time Browser Verification Loop (`browser_action` Auto-Check on UI Edits):** `pool-browser.ts` exists for headless navigation/screenshots, but isn't automatically wired to verify `http://127.0.0.1:8787` console errors / DOM state after frontend edits and attach screenshots to the chat reply.
- ✅ **Pre-Turn Snapshot UI Polish:** `#revertTurnBtn` is wired for the latest turn, but per-message `↺ Revert to here` checkpoints (rewind both code + chat conversation state together, like Claude Code `/rewind` or Cursor checkpoints) are missing.
- ✅ **Automated Git Commit / PR / Branch Helpers:** One-tap `Create Branch`, `Stage & Commit (Conventional Commit)`, `Open PR`, and `Resolve Merge Conflicts` tools/UI actions.
- ✅ **Hooks System (`PreToolUse`, `PostToolUse`, `Stop`):** Added `.iris/hooks.json` lifecycle hook runner in `pool-policy.ts`.

---

## 2. Chat Bot Gaps (vs Grok Chat, ChatGPT, Claude, Antigravity)

### 2.1 Rich Output, Artifacts & Interactive UI
- ✅ **Native Mermaid Diagram Rendering:** Added offline SVG flowchart rendering + source toggle in `rich-markdown.js`.
- ✅ **LaTeX / Math Rendering:** Added inline `$...$` and block `$$...$$` math rendering in `rich-markdown.js`.
- ✅ **Sandboxed Artifact Side-Pane / Fullscreen Preview & Versioning:** Claude Artifacts / Antigravity Artifacts open interactive HTML/React/SVG/Chart widgets in a dedicated resizable side pane with version history (`v1`, `v2`, `v3`), copy-code, and download buttons — currently Iris embeds `<div class="botRichMedia">` inline in the message bubble.
- ✅ **Code Block Copy Buttons:** Added `data-copy-code` Copy button on every fenced code block and Mermaid block (`rich-markdown.js` + `boot.js`).
- ✅ **Interactive Follow-Up Action Chips Under Every Bot Reply:** Missing contextual 1-tap chips (`Simplify`, `Deeper Analysis`, `Export PDF`, `Turn into Schedule`, `Ask Another Bot`, `Verify Sources`).
- ✅ **Rich Document Export (`PDF`, `DOCX`, `XLSX`, `PPTX` from Chat):** `@iris/host` bundles `render-pdf`, `render-docx`, `render-xlsx`, `render-pptx` in `dist/`, but chatbot replies lack a UI button to export any reply/table directly to PDF/CSV/XLSX/DOCX.

### 2.2 Conversation, Voice & Multimodal UX
- ✅ **Message Editing & Branching (`Edit Prompt` → Fork Thread):** Ability to edit an earlier user message in a bot thread and branch/regenerate from that point without losing the original branch.
- ✅ **Regenerate / "Retry With Another Model" Dropdown on Replies:** 1-tap regenerate or re-run the same prompt with a different model (`Switch Model & Retry`) directly on any bot message.
- ✅ **Full-Text Search Across All Bot Threads & Code Chats:** Search box to find any past answer, code snippet, or URL across all bots and coding sessions.
- ✅ **Live Duplex Voice Mode (Interruptible Speech-to-Speech):** `bots-voice-overlay.js` / `bot-voice.js` exist, but lack low-latency interruptible voice conversation (barge-in while speaking, selectable voices, live waveform, auto-endpointing) like Grok Voice / ChatGPT Advanced Voice.
- ✅ **Audio / Video / PDF / CSV Attachment Analysis in Chat:** Uploading `.pdf`, `.csv`, `.xlsx`, `.mp3`/`.wav`, or `.mp4` directly into a bot message for structured analysis (currently photo upload via `photo-shrink.js` is the primary attachment path).
- ✅ **Pinned Prompts / Bot Prompt Library & Templates:** Built-in gallery of starter bots & prompt templates (Research Analyst, Code Reviewer, Market Brief, SQL Helper, Writing Editor) with variable placeholders (`{{topic}}`).
- ✅ **Streaming Markdown Incremental Render Without Flicker:** Ensure streaming `bot_live` replies render rich Markdown tables/lists incrementally instead of flashing plain text until the turn finishes.
- ✅ **Explicit "Deep Research" Multi-Minute Mode:** Like Grok DeepSearch / ChatGPT Deep Research — spawns structured multi-query web research + cross-verification + long-form cited report with progress phases (`Planning queries → Reading 14 sources → Synthesizing`).

---

## 3. Schedule Bot & Autonomy Gaps (vs Grok Tasks, OpenClaw, Cursor Automations)

### 3.1 Scheduling, Triggers & Delivery
- ✅ **Natural-Language Schedule Builder & Visual Cron Editor:** Allow typing *"Every weekday at 8:30 AM EST"* or *"Every 2 hours except weekends"* with live next-5-runs preview and timezone picker.
- ✅ **Event-Driven Triggers (Beyond Fixed Time Crons):**
  - Git events (on commit, branch push, PR opened, CI workflow failed).
  - File-system watcher triggers (when a file in a watched folder changes).
  - Webhook / Email / RSS / Price-threshold triggers (run bot only when an incoming webhook or feed item arrives).
- ✅ **Run-History Timeline & "Compare With Previous Run" Diff View:** In the Scheduled Bots view, show a calendar/run log (`✅ Passed / ❌ Failed / 🔕 Suppressed by No-Change`) and a 1-tap side-by-side diff comparing today's briefing against yesterday's.
- ✅ **Per-Schedule Retry Policy, Backoff & Fallback Delivery:** Configurable retry count on transient 429/500 API errors, max runtime timeout, and fallback model if primary fails.
- ✅ **Interactive Schedule Controls in UI for OpenClaw Features:**
  - UI editor for `~/.iris/HEARTBEAT.md` (currently file-only).
  - UI settings panel for `~/.iris/channels.json` (Discord/Slack/Telegram/webhook URLs + test-ping button — backend `channels_get`/`channels_save` exists, UI sheet is missing).
  - UI editor for `SOUL.md` / `USER.md` profiles and `SKILL.md` browser/installer.
  - ✅ UI selector on Bot/Schedule form for `profile` (`research | analyst | repo_watcher | full`) and `notifyOn` (`always | change | error`) — wired in `bots-tab-form.js` and `bots-tab.js`.

### 3.2 Notification & Digest Richness
- ✅ **Rich Actionable Notifications (Inline Buttons on Windows & Android):** Add notification action buttons (`Open Thread`, `Run Now`, `Apply Diff`, `Snooze 1h`, `Mute Schedule`) on Android notification shade and Windows toast.
- ✅ **Custom Quiet Hours / Per-Bot Notification Priority & Sound:** Override global quiet hours for high-priority alerts (e.g., server down or price alert) while batching low-priority digests.
- ✅ **Bot Health Badge Rendering in Sidebar (`bots-tab.js`):** Backend `summarizeBotHealth` is attached to `bots_list` as `bot.health` and rendered as `.botHealthTag` pills on sidebar cards.

---

## 4. Cloud & Background Agents Gaps (vs Cursor Background Agents, Claude Code Cloud, Antigravity)

- ❌ **Always-On Remote Cloud / Docker Runner (When Local PC Is Asleep/Off):** *(Won't Build — contradicts Iris's local-first PC + GPU model; replaced by Tailscale mesh + Wake-on-LAN.)*
- ✅ **GitHub / GitLab Integration (Auto-PR Creation, PR Review Comments, Issue-to-PR):** Automatically pick up a GitHub issue or `@iris` mention on a PR, work in a clean branch/worktree, push branch, open a PR with summary + test results, and reply to PR review comments.
- ✅ **Parallel Task Queue / Multi-Repo Background Workers:** Run 3–5 independent tasks across *different* repositories concurrently in background worktrees (currently `lockedRepo` locks the host to one active repo at a time for Code chats).
- ✅ **Live Shared Web Session Link & Multi-Device Session Sync:** View and steer the exact same live streaming run simultaneously across Desktop, Tablet, and Phone with unified scroll/state sync and shareable read-only run transcripts.
- ❌ **Managed Multi-Tenant SaaS Cloud OAuth Connectors:** *(Won't Build — Iris uses local MCP servers/tokens rather than hosted SaaS OAuth brokerage.)*
- ✅ **Background Task Manager Sheet:** A unified panel listing all running Code turns, Background Subagents, Scheduled runs, Heartbeat pulses, and Image jobs with live CPU/cost/elapsed counters and 1-tap `Inspect` / `Kill`.

---

## 5. Cross-Cutting Platform, Security & UX Gaps

- ✅ **UI Settings Panels for Newly Added Host Capabilities:** Wired `autonomy-sheet.js` (Heartbeat, Channels + test ping, `SOUL.md`/`USER.md`, `SKILL.md` browser) and Self-Bench Leaderboard tab in `costs-sheet.js`.
- ✅ **Onboarding & Pairing Diagnostics UX:** Auto-QR code scan on Android camera for 1-second pairing, plus a built-in connection doctor (`Loopback / LAN / Tunnel` latency & TLS status).
- ❌ **Enterprise Multi-User RBAC:** *(Won't Build — Iris is single-owner / local-host focused.)*
- ✅ **Audit Log Export:** Exportable local audit log of all commands executed, files modified, and costs per project (CSV/JSON).
- ✅ **Keyboard Shortcut Palette (`Ctrl+K` Command Palette):** Quick switcher across chats, bots, files, settings, costs, and slash commands on Desktop.
- ✅ **Plugin / Extension Packaging System:** Bundle custom skills, bot templates, themes, and MCP servers into shareable `.iris-plugin` archives.

---

## 6. Image Generator Gaps (vs Midjourney, OpenAI GPT Image, Ideogram, Flux/BFL, Grok Imagine, Leonardo.ai, Firefly, ComfyUI)

> **What Iris Currently Has:** `generate` and `upscale` (2x/4x) across ComfyUI, A1111, Venice, and OpenAI; prompt/model/size/steps/count; multi-step `generate → upscale` builder; VRAM peak caching; encrypted gallery; cost tracking.

### 6.1 Core Editing & Generation Modes
- ✅ **Image-to-Image (`img2img` / Variations / Remix):** Upload or pick a gallery image and transform it with a `denoising_strength` slider (`0.1`–`0.95`) to preserve composition while restyling or iterating.
- ✅ **Interactive Mask Painting & Inpainting (`inpaint`):** Built-in canvas brush/eraser/lasso mask editor in the Images tab to select a region (e.g., replace object, fix hands/face, change clothing/background) and regenerate only the masked area.
- ✅ **Outpainting / Uncrop / Generative Expand:** Extend any gallery image's borders (`Left / Right / Top / Bottom` or change aspect ratio `1:1 → 16:9`) seamlessly.
- ✅ **Conversational Multi-Turn Image Editing (GPT Image / Gemini / Grok Imagine Parity):** *"Make the jacket red"*, *"Add sunglasses"*, *"Change lighting to golden hour"* — iterative chat-style edits grounded on the previous generated image.
- ✅ **Background Removal & Transparent PNG / Layer Export:** 1-click subject isolation / alpha matte (`rembg` / BiRefNet node in ComfyUI) for stickers, assets, and thumbnails.
- ✅ **Object Eraser / Magic Remove:** Brush over unwanted people/watermarks/objects to cleanly remove them without a text prompt.

### 6.2 Conditioning, Control & Consistency
- ✅ **Reference Image / IP-Adapter / Style Reference (`--sref`):** Pin 1–3 style reference images to lock color palette, brushwork, or aesthetic across generations.
- ✅ **Character Consistency (`--cref` / Face Swap / PuLID / InstantID):** Lock a person's or character's face/identity across different scenes and poses.
- ✅ **ControlNet Support (Pose / Depth / Canny Edge / Scribble):** Upload a pose/sketch/depth map or extract it from an image to control exact framing and anatomy.
- ✅ **LoRA Picker & Multi-LoRA Weight Sliders:** Discover local ComfyUI/A1111 LoRAs, search Civitai/HuggingFace metadata, attach multiple LoRAs with `0.0–1.5` weight sliders and trigger words auto-inserted into the prompt.
- ✅ **Negative Prompt Field:** Dedicated negative prompt box (plus reusable presets like *"no blur, no extra fingers, no watermark"*).
- ✅ **Seed Control (`Seed`, `Lock Seed`, `Randomize`, `Reuse Seed from Gallery`):** Essential for reproducible A/B prompt tweaks (currently missing from the composer & gallery actions).
- ✅ **Sampler, Scheduler & CFG Scale Controls:** Expose `CFG Scale` (`1.0–15.0`), `Sampler` (`euler`, `dpmpp_2m`, `uni_pc`), and `Scheduler` (`karras`, `normal`, `sgm_uniform`) in an **Advanced** drawer.
- ✅ **Aspect Ratio Quick Pills (`1:1`, `16:9`, `9:16`, `4:3`, `3:2`, `21:9`):** Commercial tools use 1-tap aspect-ratio pills instead of manual pixel width/height typing.

### 6.3 Prompting, Text & Quality Enhancement
- ✅ **AI Prompt Enhancer / Magic Expand & Style Presets:** 1-tap prompt expander (like Midjourney/Ideogram/Leonardo) plus curated style chips (`Photorealistic`, `Cinematic`, `Anime`, `UI Mockup`, `3D Render`, `Line Art`, `Logo/Vector`).
- ✅ **Typography / Accurate Text-in-Image Routing (Ideogram / GPT Image Parity):** Auto-route prompts containing quoted text (`"GRAND OPENING"`) to typography-strong models (Ideogram / GPT Image / Flux).
- ✅ **Face Restoration & Detailers (`ADetailer` / CodeFormer / GFPGAN):** Optional post-pass toggle in ComfyUI/A1111 to sharpen eyes, faces, and hands automatically.
- ✅ **Tile / Seamless Pattern Mode:** Toggle for game textures, wallpapers, and wrapping patterns.
- ✅ **Multi-Image Grid & Batch Variations (`2x2` Midjourney Grid + `U1–U4` / `V1–V4`):** Generate 4 fast previews, click `U2` to upscale #2 or `V2` to make 4 subtle variations of #2.

### 6.4 Gallery, Workflow & Multimodal Expansion
- ✅ **Gallery Search, Tags, Favorites (`★`), Folders & Collections:** Filter gallery by prompt text, model, engine, date, or favorites; bulk-select to delete, tag, or export ZIP.
- ✅ **Full Metadata Inspector & "Load Settings from Image" (PNG Info):** View exact `prompt`, `negative_prompt`, `seed`, `steps`, `CFG`, `sampler`, `model`, `LoRAs`, `cost`, and `generation_time` on every gallery item, with 1-tap **Copy All Settings to Composer**.
- ✅ **Before / After Split Slider for Upscales & Edits:** Interactive drag slider comparing original vs upscaled/edited image side-by-side.
- ✅ **Custom ComfyUI Workflow JSON Import & Parameter Binding:** Drop any ComfyUI API-format `.json` workflow into Iris, auto-expose its `prompt`/`seed`/`image` inputs as UI controls, and run it from Phone/Desktop.
- ✅ **Image-to-Video / Short Clip Generation (Grok Imagine / Runway / Luma / Wan / Kling Parity):** Animate any gallery image or prompt into a 4–10s video clip (local ComfyUI Wan/AnimateDiff/SVD or cloud video API) with gallery playback.
- ✅ **SVG / Vector Export (`Recraft` Parity):** Vectorize generated icons/logos into clean editable `.svg` files.
- ✅ **Live Step-by-Step Latent Preview During Generation:** Stream blurry-to-sharp ComfyUI WebSocket preview frames (`b_preview`) into the progress card instead of only a numeric step counter.

---

## 7. Additional Coding Agent & AI IDE Gaps (Windsurf, Aider, Cline / Roo Code, Devin, Replit Agent, OpenHands)

- ✅ **Tree-sitter PageRank Repo Map (`Aider` Parity):** Build a compact AST dependency-ranked map of the most central classes/functions across the repo (instead of flat `git ls-files`) so the model sees key architecture in <1,500 tokens.
- ✅ **Real-Time IDE Flow Awareness (`Windsurf Cascade` Parity):** Stream active editor cursor position, open tabs, linter squiggles, and recent terminal failures automatically into the agent context without manual `@file` tagging.
- ✅ **Per-Step Workspace Checkpoints (`Cline / Roo Code` Parity):** Snapshot after *every* tool step (not just once before a turn) so you can rewind to step 4 of 12 instead of all-or-nothing.
- ✅ **Browser Console & Network Log Capture (`Cline / Devin` Parity):** Automatically attach `console.error`, uncaught exceptions, and failed `fetch`/WS network responses from `browser_action` when testing `localhost:PORT`.
- ✅ **Interactive Human Takeover Mid-Turn (`Devin / Antigravity` Parity):** Pause a running browser/terminal tool step so the human can complete a 2FA/login/CAPTCHA or interactive prompt and tap **Resume**.
- ✅ **Auto-Commit Per Verified Edit + `/undo` (`Aider` Parity):** Optional toggle to auto-create a clean Conventional Commit after each verified edit batch with 1-tap `git revert`.
- ✅ **Custom Mode Builder (`Roo Code` Parity):** UI to create custom Code modes (e.g. *Security Auditor*, *UI Polish*, *DB Migrator*) with custom system instructions and per-mode allowed tool subsets.
- ❌ **Ephemeral Cloud Docker Sandbox Execution (`OpenHands / SWE-agent` Parity):** *(Won't Build — replaced by local git worktrees + command permissions.)*
- ❌ **One-Click Cloud Preview Deploy (`Replit Agent` Parity):** *(Won't Build — Iris previews locally via `preview-ui.js` / `localhost:PORT`.)*

---

## 8. Research, Knowledge & Desktop Launcher Gaps (Perplexity, NotebookLM, Raycast AI, n8n / Zapier, Open WebUI / LobeChat)

- ✅ **Search Focus Modes (`Perplexity` Parity):** Dedicated search/research scope toggles (`Web`, `Academic / arXiv`, `SEC / Finance`, `Reddit / Social`, `GitHub / Code`, `Local Docs`).
- ✅ **Local RAG Vector Knowledge Bases (`Open WebUI / NotebookLM` Parity):** Chunk, embed, and index local folders, PDFs, Markdown docs, and URLs into a persistent vector DB (e.g., LanceDB / SQLite-vec) attachable to any Chatbot or Code session.
- ✅ **Multi-Source Grounded Binders & Audio Overview (`NotebookLM` Parity):** Attach a bundle of PDFs/links/reports to a bot, enforce strict source-only citations, and generate a spoken **Audio Briefing / Podcast Summary** (TTS dialogue or concise executive audio) for `News Bot` / `Argus Report` / Morning Digest.
- ✅ **Multi-Model Arena Side-by-Side (`LobeChat / Open WebUI` Parity):** Send one prompt to 2–3 models concurrently, view answers side-by-side, and vote/route winner telemetry straight into `self-bench.ts`.
- ✅ **Global OS Hotkey & Screen/Selection Capture (`Raycast AI` Parity):** System-wide shortcut (e.g., `Alt+Space` / `Ctrl+Shift+Space`) on Windows to capture selected text, clipboard, or active window screenshot and run a quick Iris action anywhere.
- ✅ **Visual Node-Based Automation Canvas (`n8n / Zapier / Make` Parity):** Drag-and-drop visual workflow builder for Scheduled Bots & Routines (`Trigger → Condition / Branch → Bot Step → Loop → Webhook / Email / File`) alongside prompt-only schedules.
- ✅ **Related Follow-Up Question Chips (`Perplexity` Parity):** Auto-suggest 3 contextual next questions under every research/chat reply.

---

## 9. Remote Access, Networking & Mobile Companion Gaps (Tailscale, Termius, Blink Shell)

- ✅ **Zero-Config Mesh Networking (`Tailscale / WireGuard` Parity):** Built-in Tailscale detection or encrypted mesh discovery so Phone/Tablet/Desktop stay connected seamlessly across cellular/Wi-Fi without tunnel URL churn or manual pairing codes.
- ✅ **Wake-on-LAN (WoL) Host Wakeup (`Termius` Parity):** Send a magic WoL packet from Android/PWA to wake a sleeping host PC before running a prompt.
- ✅ **Interactive Mobile SSH / Shell Tab (`Termius / Blink` Parity):** Full mobile-ergonomic terminal tab (with extra keys row `Ctrl`, `Tab`, `Esc`, `↑/↓`, swipe history) for direct manual shell overrides on Android/Tablet.
- ✅ **Rich Haptic & Audio Chime Profiles:** Distinct vibration/sound patterns for *Reply Ready*, *Approval Needed*, *Scheduled Alert*, and *Error*.

---

## 10. Advanced Creative, Image, Video & Audio Gaps (Krea.ai, Magnific AI, Recraft, InvokeAI, Civitai, ElevenLabs, Runway)

- ✅ **Real-Time Live Sketch-to-Image Canvas (`Krea.ai` Parity):** Interactive drawing/shape canvas that streams `<200ms` LCM/Turbo image updates live as you paint or drag composition elements.
- ✅ **Creative Detail-Injection Upscaler (`Magnific AI` Parity):** Upscale with `Creativity`, `HDR`, and `Resemblance` sliders to synthesize high-frequency skin, fabric, foliage, and architectural detail.
- ✅ **Brand Color Palette Locking (`Recraft` Parity):** Pin exact hex color swatches so generated logos, icons, and UI illustrations strictly match a brand palette.
- ✅ **Infinite Unified Layer Canvas (`InvokeAI` Parity):** Pan/zoom canvas with non-destructive layers, brush masks, regional text prompting, and seamless outpainting in one studio view.
- ✅ **In-App Model & LoRA Browser (`Civitai / Tensor.art` Parity):** Browse/search community checkpoints, LoRAs, and embeddings with sample images, trigger words, and 1-click download into ComfyUI's `models/` folder.
- ✅ **Audio, Voice Cloning & Music Generation (`ElevenLabs / Suno` Parity):** Custom cloned/expressive voices for bot TTS/Audio Briefings, plus sound-effect and background-music generation tools.
- ✅ **Video Lip-Sync, Motion Brush & Camera Controls (`Runway / Kling / Luma` Parity):** Paint motion regions on a generated image, set camera pan/zoom/orbit presets, and generate 4–10s video clips.

