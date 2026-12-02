# Set up your coding-agent CLIs

This guide gets the command-line tools ready. Most people need the Cursor CLI or the Antigravity CLI.

Iris does not use these tools for phone prompts yet. Cursor and Antigravity still run through their desktop apps. Setting the tools up now means they are ready when Iris adds command-line support.

Last checked: 29 November 2026, against the official pages linked below. If a command changes, the official page is right.

## Which one do I need?

| Tool            | Command | Choose it when                                                                        | Status                                                                |
| --------------- | ------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Cursor CLI      | `agent` | You already use Cursor                                                                | Recommended for Iris                                                  |
| Antigravity CLI | `agy`   | You sign in with a personal Google account                                            | Recommended for Google accounts                                       |
| Grok Build      | `grok`  | You want to use Grok from xAI                                                         | Optional. Check access and pricing on x.ai first                      |
| Gemini CLI      | `gemini` | You have a paid Gemini API key, or a Gemini Code Assist Standard or Enterprise license | Not for personal Google accounts. Access for those ended 18 June 2026 |

## Before you start

- **Open the right window.** On Windows, press the Windows key, type `PowerShell`, and press Enter. On a Mac, open Terminal. On Linux, open your terminal app.
- **Keep secrets out of chat.** Never paste passwords or API keys into a chat window, a ticket, or a file in your project. Use the sign-in pages, or set keys as environment variables.
- **Open a new window after each install.** A new terminal picks up the new command. If a command says "not recognized" or "not found", close the terminal and open it again.

## Cursor CLI (`agent`)

Official guide: https://cursor.com/docs/cli/installation

### 1. Install

Windows (PowerShell):

```powershell
irm 'https://cursor.com/install?win32=true' | iex
```

macOS, Linux, or WSL:

```bash
curl https://cursor.com/install -fsS | bash
```

### 2. Check it works

```powershell
agent --version
```

You should see a version number. On macOS or Linux, if the command is not found, add `~/.local/bin` to your PATH, as the official page explains.

### 3. Sign in

```powershell
agent login
```

Follow the sign-in steps that appear. To check that you are signed in, run:

```powershell
agent status
```

### 4. Try one prompt (optional)

```powershell
agent -p "Reply with the word OK."
```

This uses your Cursor usage.

### Notes

- **Team plans:** if your team admin turned on "Disable CLI headless mode" (Team Settings > Security & automation), `agent -p` stops with an error. Ask your admin.
- **Updates:** run `agent update`.
- **Two programs named `agent`:** on some computers another tool also installs `agent`. On Windows, run `where.exe agent`. The first line is the program that runs. If it is not Cursor's, use the full path to Cursor's `agent`.
- **Security warnings:** some people report that Windows Security blocks the installer script. Read the official page, and check the Cursor forum, before you change security settings. Do not turn protection off for the whole computer.

## Antigravity CLI (`agy`)

Official guides:

- Install: https://antigravity.google/docs/getting-started?tab=cli
- Sign in: https://antigravity.google/docs/install?tab=cli
- Commands: https://antigravity.google/docs/cli/reference/

### 1. Install

Windows (PowerShell):

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

macOS or Linux:

```bash
curl -fsSL https://antigravity.google/cli/install.sh | bash
```

The default install folder is `C:\Users\<you>\AppData\Local\agy\bin` on Windows, and `~/.local/bin/agy` on macOS and Linux.

### 2. Check it works

```powershell
agy --version
```

### 3. Sign in (do this before anything else)

```powershell
agy
```

The first start asks a few setup questions: colour scheme, screen mode, and whether you trust the folder. Then, if no saved sign-in is found, your browser opens. For a personal Google account, choose Google sign-in. Headless runs use the sign-in saved here, so this step is required.

### 4. Try one prompt (optional, can hang)

```powershell
agy -p "In one sentence, what is a git rebase?"
```

Known issue: in some setups, `agy -p` prints nothing or hangs when its output is not a terminal. See GitHub issues [#76](https://github.com/google-antigravity/antigravity-cli/issues/76) and [#318](https://github.com/google-antigravity/antigravity-cli/issues/318). If it hangs, press Ctrl+C. The interactive `agy` still works.

### Terms & Limits (Antigravity Terms §6, Nov 30 2026)

The ACP leg and headless `agy -p "/usage"` polling are permitted for your own personal account. Iris strictly enforces these limits:
- Never read, copy, or reuse `agy` OAuth tokens outside the CLI.
- Never expose Antigravity as a raw model endpoint in the LiteLLM pool.
- Never share one Antigravity sign-in across multiple paired users.

### Advanced: Gemini API key (pay per use)

Use this only if you do not want to sign in with a Google account. Store the key in an environment variable, never in chat. In `~/.gemini/antigravity-cli/settings.json` (on Windows, `%USERPROFILE%\.gemini\antigravity-cli\settings.json`), set `"modelProvider": "gemini"`, and set the `GEMINI_API_KEY` environment variable. The official sign-in page has the details.

## Grok Build (`grok`)

Official guides:

- Install and overview: https://docs.x.ai/build/overview
- Scripts and headless runs: https://docs.x.ai/build/cli/headless-scripting

### 1. Install

Windows (PowerShell):

```powershell
irm https://x.ai/cli/install.ps1 | iex
```

macOS, Linux, or WSL:

```bash
curl -fsSL https://x.ai/cli/install.sh | bash
```

### 2. Sign in

In your project folder, run:

```powershell
grok
```

The first start opens your browser to sign in. On a remote machine without a browser, run `grok login --device-auth`. For scripts, use an API key in the `XAI_API_KEY` environment variable, never in chat.

### 3. Check it works

Inside Grok, ask: `Explain this repo.` A readable answer means it works.

### Notes

- The official overview lists a sign-in account or an API key as requirements. The overview page does not mention a paid subscription or a beta label, so check xAI's pricing and access before you install.
- Update with `grok update`.
- Iris does not use Grok Build yet.

## Gemini CLI (`gemini`)

**Read this first.** On 18 June 2026, Gemini CLI stopped serving Google AI Pro and Ultra subscribers, and free Gemini Code Assist for individuals. For a personal Google account, use the Antigravity CLI above.

Gemini CLI still works with a paid Gemini API key, or with a Gemini Code Assist Standard or Enterprise license.

- Announcement: https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/
- Project and setup: https://github.com/google-gemini/gemini-cli

Install (needs Node.js; the project page lists the version it needs):

```powershell
npm install -g @google/gemini-cli
```

## Troubleshooting

- **"Not recognized" or "not found":** open a new terminal and try again.
- **The wrong program runs:** on Windows, `where.exe <command>` lists every program with that name. The first line is the one that runs.
- **The sign-in page does not open:** copy the address shown in the terminal into your browser, or use the device-code option where the tool offers one.
- **A key ended up in chat:** revoke it in the provider's dashboard, and create a new one.

## Checking from the phone

The Iris phone app's setup sheet does the setup for you. Tap "Install all". Iris shows every command first, and runs them only after you confirm. For each tool that needs it, a sign-in window opens on your computer. Finish the sign-in there, and Iris checks by itself. Press "Check again" to refresh the list.

If `agent` or `agy` is "not recognized" in a terminal you opened before an install, close it and open a new window. The new window reads the updated PATH.

## Where this fits in Iris

Cursor and Antigravity still run through their desktop apps until Iris ships command-line support. Progress is tracked in `docs/features/cli-legs.md`.
