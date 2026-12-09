import { closeSheet, openSheet } from "./shell.js";

let latestStatus = null;
let sendFn = null;

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function statusSummary(st) {
  if (!st) return { badge: "Checking…", ok: false, cls: "" };
  if (st.authenticated) return { badge: `Connected · @${esc(st.login || "github")}`, ok: true, cls: "obOk" };
  if (st.authLost) return { badge: "Expired / Needs Reauth", ok: false, cls: "obWarn" };
  return { badge: "Not Connected", ok: false, cls: "" };
}

export function githubOnboardingRow(st) {
  latestStatus = st ?? latestStatus;
  const s = statusSummary(latestStatus);
  const btnLabel = s.ok ? "Manage" : latestStatus?.authLost ? "Reauthorize" : "Connect GitHub";
  return (
    `<div class="obRow" id="obGithubRow"><div class="obText">` +
    `<div class="obTitle">GitHub Access (Repos &amp; Argus)</div>` +
    `<div class="obHint">${s.ok ? `Signed in as @${esc(latestStatus.login || "github")} (${esc(latestStatus.source || "token")}). Passed automatically to all bots.` : esc(latestStatus?.reason || "Connect GitHub once so Argus and repo bots can scan all your repositories.")}</div>` +
    `</div><button type="button" class="obBtn" data-ob="githubWizard">${btnLabel}</button></div>`
  );
}

export function openGithubAuthWizard(send, st) {
  if (typeof send === "function") sendFn = send;
  if (st) latestStatus = st;
  const s = statusSummary(latestStatus);
  const canGh = latestStatus?.ghInstalled !== false;
  openSheet(
    `<h3>GitHub Access &amp; Reauthorization</h3>` +
      `<p class="hint">Iris passes your GitHub token automatically to all bots (including <b>Argus Report</b>). Scans use <code>--dry-run</code> and burn zero GitHub Actions minutes.</p>` +
      `<div class="obRow"><div class="obText"><div class="obTitle">Status</div>` +
      `<div class="obHint" id="ghWizardState">${esc(s.badge)}</div></div>` +
      `<button type="button" class="obBtn" data-gh="recheck">Refresh</button></div>` +
      `<section style="margin:10px 0;padding:10px 12px;border:1px solid var(--accent,#0e639c);border-radius:10px;background:rgba(14,99,156,.12)">` +
      `<div class="obTitle" style="font-weight:700">Option 1 · One-Click Browser Sign-In (Recommended)</div>` +
      `<div class="obHint" style="margin:4px 0 8px">Uses GitHub CLI (<code>gh</code>) on your PC — no manual token copying needed.</div>` +
      `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">` +
      `<button type="button" class="obBtn" data-gh="ghLogin" ${canGh ? "" : "disabled"}>${canGh ? "Sign in with GitHub (Browser)" : "gh CLI not found"}</button>` +
      `<a class="obBtn" id="ghDeviceLink" href="https://github.com/login/device" target="_blank" rel="noopener" hidden>Open GitHub Device Page</a>` +
      `</div>` +
      `<div id="ghCodeBox" style="margin-top:8px;font-size:15px;font-weight:700;letter-spacing:1px" hidden></div>` +
      `</section>` +
      `<section style="margin:10px 0;padding:10px 12px;border:1px solid var(--border,#333);border-radius:10px">` +
      `<div class="obTitle" style="font-weight:700">Option 2 · Paste Personal Access Token</div>` +
      `<div class="obHint" style="margin:4px 0 8px">Needs read scopes (<code>repo</code>, <code>read:org</code>). <a href="https://github.com/settings/tokens/new?scopes=repo,read:org&description=Iris+Argus" target="_blank" rel="noopener">Create token on GitHub</a></div>` +
      `<div style="display:flex;gap:6px;align-items:center">` +
      `<input id="ghTokenInput" type="password" placeholder="Paste ghp_... or github_pat_..." autocomplete="off" style="flex:1;min-width:0;padding:6px 8px;font-size:13px">` +
      `<button type="button" class="obBtn" data-gh="saveToken">Verify &amp; Save</button>` +
      `</div></section>` +
      `<div id="ghWizardMsg" class="obHint" aria-live="polite" style="margin:8px 0"></div>` +
      `<div style="display:flex;gap:8px">` +
      (s.ok ? `<button type="button" class="opt" data-gh="logout">Disconnect GitHub</button>` : "") +
      `<button type="button" class="opt" data-gh="done">Done</button></div>`,
  );
  const sheet = document.getElementById("sheet");
  sheet?.removeEventListener("click", onWizardClick);
  sheet?.addEventListener("click", onWizardClick);
  sendFn?.({ type: "github_auth_status", fresh: true });
}

function setMsg(text) {
  const el = document.getElementById("ghWizardMsg");
  if (el) el.textContent = text;
}

function onWizardClick(ev) {
  const btn = ev.target.closest?.("[data-gh]");
  if (!btn) return;
  const act = btn.getAttribute("data-gh");
  if (act === "done") { closeSheet(); return; }
  if (act === "recheck") { setMsg("Checking GitHub authorization…"); sendFn?.({ type: "github_auth_status", fresh: true }); }
  else if (act === "ghLogin") { setMsg("Starting GitHub browser sign-in…"); sendFn?.({ type: "github_auth_gh_login" }); }
  else if (act === "logout") { setMsg("Disconnecting GitHub…"); sendFn?.({ type: "github_auth_logout" }); }
  else if (act === "saveToken") {
    const inp = document.getElementById("ghTokenInput");
    const token = inp?.value?.trim() || "";
    if (!token) { setMsg("Paste your GitHub token first."); return; }
    setMsg("Verifying token with GitHub…");
    sendFn?.({ type: "github_auth_save_token", token });
    if (inp) inp.value = "";
  }
}

export function receiveGithubAuthMessage(msg) {
  if (msg.githubAuth) latestStatus = msg.githubAuth;
  if (msg.status) latestStatus = msg.status;
  const stateEl = document.getElementById("ghWizardState");
  if (stateEl && latestStatus) stateEl.textContent = statusSummary(latestStatus).badge;
  if (msg.type === "github_auth_save_result") {
    setMsg(msg.ok ? `Connected as @${msg.status?.login || "github"}! All bots now have GitHub access.` : `Failed: ${msg.error || "Invalid token."}`);
  } else if (msg.type === "github_auth_login_progress") {
    if (msg.stage === "starting") setMsg("Launching GitHub device flow…");
    else if (msg.stage === "code") {
      const box = document.getElementById("ghCodeBox");
      const link = document.getElementById("ghDeviceLink");
      if (box) { box.textContent = `One-time code: ${msg.code}`; box.hidden = false; }
      if (link) link.hidden = false;
      setMsg(`Enter code ${msg.code} in the GitHub browser window. Waiting for confirmation…`);
    } else if (msg.stage === "done") {
      setMsg(`All set! Connected as @${msg.status?.login || "github"}.`);
    } else if (msg.stage === "error") {
      setMsg(`Sign-in failed: ${msg.error || "Unknown error"}`);
    }
  }
}
