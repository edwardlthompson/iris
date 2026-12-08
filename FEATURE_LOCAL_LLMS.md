# Feature Notes: Local LLMs and Chat UX

> Bi-directionally synced with [`BUILD_PLAN.md`](BUILD_PLAN.md) via `scripts/lib/sync_feature_local_llms.py` (auto-triggered on edit via `.cursor/hooks.json` and on push via `.github/workflows/sync-feature-local-llms.yml`).
>
> - **Add** items below as `[ ] <description>` (or `- [ ] <description>` / `- 🔲 <description>`) → automatically added to `BUILD_PLAN.md` under `### Local agent (This Computer)`.
> - **Complete** items (`- ✅ ...`) in `BUILD_PLAN.md` → matching items are automatically removed from this list.

## Upcoming Ideas

_No pending items. The Iris Brainstorm Bot list (2026-12-08) is archived in `COMPLETED_TASKS.md`, so it is not queued again._

## Chat and navigation

- ✅ Back handling: from the chatbots menu, pressing Back should return to the bot menu instead of exiting the app.
- ✅ App-exit confirmation: when Back would leave the app, show a note asking the user to press Back again to confirm exit.
- ✅ Preserve typed prompts: when a chatbot turn finishes, do not delete or replace any prompt the user is currently typing.
- ✅ In the live view, if the user is already at the bottom, keep following new content and jump to the bottom of a newly displayed code block.
- ✅ Prevent large edit blocks from causing the live view to stop following the bottom of the chat.

## Coding chat and settings

- ✅ Make the coding-chat turn cap adjustable in Coding Chat settings.
- ✅ Condense message-box and coding-chat settings into a clean popup menu.
- ✅ Leave room in the popup for future settings, including a per-turn budget.

## Image generation in chat

- ✅ Allow the Coding bot and other chat bots to use the existing image-generation technology.
- ✅ Allow a user to request an asset, such as an app logo, from within a coding chat.
- ✅ Have the coding chat convert the request into the proper prompt and select the image model most appropriate for the task.
- ✅ Reveal three generated image options in the coding chat for the user to choose from.

## Local models and product ideas

- ✅ Add local-model support and model capability detection.
- ✅ Add fallback behavior when a selected model is unavailable.
- ✅ Fix and improve the cost leaderboard.
- ✅ Add a Leaderboard link to the Usage full-screen menu.
- ✅ Consider raising the $2.00 turn cap.
- ✅ Consider an Android widget.
