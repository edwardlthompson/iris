/**
 * Pure rules and markup for the command-line checklist in the onboarding sheet. No DOM, no storage,
 * no sockets, so it can be tested. The computer supplies the status and the commands. This file
 * only decides what to show.
 */

/** The tools counted in the checklist's progress. The others are optional. */
export const RECOMMENDED = ["cursor", "antigravity"];

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

/** A tool is ready when its command is installed and the person has ticked "Signed in". */
export function toolReady(tool, signedIn) {
  return Boolean(tool?.installed) && Boolean(signedIn);
}

/** How many recommended tools are ready, out of how many there are. */
export function checklistProgress(tools, signedIn, ids = RECOMMENDED) {
  const list = Array.isArray(tools) ? tools : [];
  const ready = ids.filter((id) => toolReady(list.find((t) => t.id === id), signedIn?.[id])).length;
  return { ready, total: ids.length };
}

/**
 * The install command for the computer's system, or null when the tool has no installer for that system (fx has none
 * for Windows). The computer reports which system it runs on.
 */
export function commandFor(entry, platform) {
  const cmd = platform === "win32" ? entry.install.windows : entry.install.unix;
  return cmd ?? null;
}

/** The line that replaces the command when a tool has no installer for this computer. Null when it has one. */
export function noInstallerNote(entry, platform) {
  if (commandFor(entry, platform) !== null) return null;
  const system = platform === "win32" ? "Windows" : "this computer";
  return `${entry.name} has no ${system} installer. Install it from ${entry.installSource}.`;
}

/** The short line under a tool's name. A warning comes before anything else. */
export function toolLine(tool) {
  if (!tool) return "Checking…";
  if (tool.warning) return tool.warning;
  if (!tool.installed) return "Not installed yet";
  return tool.version ? `Installed · ${tool.version}` : "Installed";
}

/** The line above the tool list: how many are ready, and when the computer was last checked. */
export function summaryText(reply, signedIn) {
  if (!reply) return "Checking…";
  const { ready, total } = checklistProgress(reply.tools, signedIn);
  const when = reply.checkedAt
    ? ` · checked ${new Date(reply.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : "";
  return `${ready} of ${total} recommended tools ready${when}`;
}

/** One tool: the command to run on the computer, a copy button, the sign-in step, and a tick. */
export function cliRowHtml(entry, tool, signed, platform) {
  const cmd = commandFor(entry, platform);
  const install =
    cmd === null
      ? `<p class="hint">${escapeHtml(noInstallerNote(entry, platform))}</p>`
      : `<p class="hint">Run this on your computer, in a terminal:</p>` +
        `<div class="cliCmdRow"><code>${escapeHtml(cmd)}</code>` +
        `<button type="button" class="cliBtn" data-ob="cliCopy" data-cmd="${escapeHtml(cmd)}">Copy</button></div>`;
  const check = entry.versionArgs ? `${entry.command} ${entry.versionArgs.join(" ")}` : null;
  const signIn = entry.signInCommand
    ? `Then sign in: <code>${escapeHtml(entry.signInCommand)}</code>. ${escapeHtml(entry.signInNote)}`
    : escapeHtml(entry.signInNote);
  const optional = entry.recommended ? "" : ` <span class="cliOpt">(optional)</span>`;
  return (
    `<details class="cliTool" data-cli="${escapeHtml(entry.id)}">` +
    `<summary><span class="cliName">${escapeHtml(entry.name)}${optional}</span>` +
    `<span class="cliLine" data-cli-line="${escapeHtml(entry.id)}">${escapeHtml(toolLine(tool))}</span></summary>` +
    `<div class="cliBody">` +
    install +
    (check ? `<p class="hint">Check it: <code>${escapeHtml(check)}</code></p>` : "") +
    `<p class="hint">${signIn}</p>` +
    (entry.signInArgs
      ? `<button type="button" class="cliBtn" data-ob="cliSignIn" data-tool="${escapeHtml(entry.id)}">Sign in on this computer</button>`
      : "") +
    `<label class="cliSigned"><input type="checkbox" data-cli-signed="${escapeHtml(entry.id)}"${
      signed ? " checked" : ""
    }> Signed in</label>` +
    (entry.note ? `<p class="hint">${escapeHtml(entry.note)}</p>` : "") +
    `<p class="hint">Guide: ${escapeHtml(entry.guide)}</p>` +
    `</div></details>`
  );
}

/** The inside of the checklist block. Before the first answer it says so. */
export function cliBlockHtml(reply, signedIn) {
  if (!reply || !Array.isArray(reply.catalog)) {
    return `<p class="hint" id="cliSummary">Checking…</p>`;
  }
  const tools = Array.isArray(reply.tools) ? reply.tools : [];
  const rows = reply.catalog
    .slice()
    .sort((a, b) => Number(b.recommended) - Number(a.recommended))
    .map((entry) =>
      cliRowHtml(
        entry,
        tools.find((t) => t.id === entry.id),
        Boolean(signedIn?.[entry.id]),
        reply.platform,
      ),
    )
    .join("");
  return `<p class="hint" id="cliSummary">${escapeHtml(summaryText(reply, signedIn))}</p>${rows}`;
}
