/**
 * Project checks sheet (FU-02, FU-06 consent): the phone screens for specs, the reviewer fix, the security scan,
 * deploy watches and meeting consent. Every renderer returns HTML and every builder returns one host message, so the
 * sheet only sends what the owner taps. Posting a scan comment to a pull request needs a second confirm in boot.js.
 */
import { closeButtonHtml } from "./close-button.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const text = (value) => String(value ?? "").trim();

export const SPEC_STAGES = ["requirements", "design", "tasks"];

/** The sheet's frame. Each section fills its own element, so a reply never wipes what the owner is typing. */
export function projectChecksShellHtml() {
  return (
    `<h3>✅ Project checks</h3>` +
    `<h4>Specs</h4><div id="pcSpecs" class="hint">Loading specs…</div>` +
    `<div id="pcSpec"></div>` +
    `<div id="pcNewSpec">${newSpecHtml()}</div>` +
    `<h4>Reviewer</h4><button type="button" class="opt" data-pc="review">Review the current diff</button>` +
    `<div id="pcReview"></div>` +
    `<h4>Security scan</h4><button type="button" class="opt" data-pc="scan">Run the scan</button>` +
    `<div id="pcSecurity"></div>` +
    `<h4>Deploy watches</h4><div id="pcDeploy" class="hint">Loading watches…</div>` +
    `<div id="pcDeployAdd">${deployWatchAddHtml()}</div>` +
    `<h4>Meeting consent</h4><div id="pcConsent">${consentFormHtml()}</div>` +
    `<div id="pcConsentStatus"></div>` +
    closeButtonHtml()
  );
}

export function specListHtml(slugs = []) {
  const list = Array.isArray(slugs) ? slugs : [];
  if (!list.length) return `<p class="hint">No specs yet. Create one below.</p>`;
  return list
    .map((s) => `<button type="button" class="opt" data-pc="spec-open" data-slug="${esc(s)}">${esc(s)}</button>`)
    .join("");
}

export function specDetailHtml(spec, next) {
  if (!spec) return `<p class="hint">That spec was not found.</p>`;
  const approvals = SPEC_STAGES.map((s) => `${s}: ${spec.approved?.[s] ? "approved" : "not yet"}`).join(" · ");
  const approve = next
    ? `<button type="button" class="opt" data-pc="spec-approve" data-slug="${esc(spec.slug)}" data-stage="${esc(next)}">Approve ${esc(next)}</button>`
    : `<p class="hint">Every stage is approved.</p>`;
  return (
    `<h4>${esc(spec.title)}</h4>` +
    `<p class="hint">${esc(approvals)}</p>` +
    `<label class="hint">Requirements<textarea data-pc-field="requirements" rows="4">${esc(spec.requirements)}</textarea></label>` +
    `<label class="hint">Design<textarea data-pc-field="design" rows="4">${esc(spec.design)}</textarea></label>` +
    `<p class="hint">Tasks: ${Array.isArray(spec.tasks) ? spec.tasks.length : 0}</p>` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap">` +
    `<button type="button" class="opt" data-pc="spec-save" data-slug="${esc(spec.slug)}">Save text</button>${approve}</div>`
  );
}

export function newSpecHtml() {
  return (
    `<label class="hint">New spec slug<input data-pc-field="slug" placeholder="checkout-flow" autocomplete="off" /></label>` +
    `<label class="hint">Title<input data-pc-field="title" autocomplete="off" /></label>` +
    `<button type="button" class="opt" data-pc="spec-create">Create spec</button>`
  );
}

export function bugbotHtml(result = {}) {
  if (!result.ok) return `<p class="hint">${esc(result.error || result.text || "The review did not run.")}</p>`;
  const findings = Array.isArray(result.findings) ? result.findings : [];
  if (!findings.length) return `<p class="hint">${esc(result.text || "No findings.")}</p>`;
  return findings
    .map(
      (f) =>
        `<div class="uxSplitRow"><span class="uxTrunc"><b>${esc(f.severity)}</b> ${esc(f.file)}:${Number(f.line) || 0} ` +
        `<small>${esc(f.summary)}</small></span>` +
        `<button type="button" class="opt uxInlineBtn" data-pc="fix" data-finding="${esc(JSON.stringify(f))}">Fix</button></div>`,
    )
    .join("");
}

export function securityHtml(result = {}) {
  if (!result.ok) return `<p class="hint">${esc(result.error || "The scan did not run.")}</p>`;
  const total = Number(result.total) || 0;
  const post =
    total > 0 ? `<button type="button" class="opt" data-pc="post">Post these findings to the pull request</button>` : "";
  return (
    `<p class="hint">${total} finding${total === 1 ? "" : "s"}</p>` +
    `<pre style="white-space:pre-wrap;font-size:12px;max-height:180px;overflow:auto">${esc(result.text || "")}</pre>` +
    post
  );
}

export function deployWatchHtml(watches = []) {
  const list = Array.isArray(watches) ? watches : [];
  if (!list.length) return `<p class="hint">No deploy watches yet.</p>`;
  return list
    .map(
      (w) =>
        `<div class="uxSplitRow"><span class="uxTrunc"><b>${esc(w.status)}</b> ${esc(w.url)} ` +
        `<small>${esc(w.lastResult || "not checked yet")}</small></span></div>`,
    )
    .join("");
}

export function deployWatchAddHtml() {
  return (
    `<label class="hint">Deploy URL (https)<input data-pc-field="url" autocomplete="off" /></label>` +
    `<label class="hint">Repo (optional)<input data-pc-field="repo" autocomplete="off" /></label>` +
    `<button type="button" class="opt" data-pc="deploy-add">Watch this deploy</button>`
  );
}

export function consentFormHtml() {
  return (
    `<label class="hint">Meeting ID<input data-pc-field="meetingId" autocomplete="off" /></label>` +
    `<label class="hint">Title<input data-pc-field="title" autocomplete="off" /></label>` +
    `<label class="hint"><input type="checkbox" data-pc-field="everyoneNotified" /> Everyone in the meeting knows it is recorded</label>` +
    `<label class="hint"><input type="checkbox" data-pc-field="keepAudio" /> Keep the raw audio after transcription</label>` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap">` +
    `<button type="button" class="opt" data-pc="consent-give">Record consent</button>` +
    `<button type="button" class="opt" data-pc="consent-check">Check</button>` +
    `<button type="button" class="opt" data-pc="consent-revoke">Revoke</button></div>`
  );
}

/** The consent status line after a check, give or revoke. Audio is deleted after transcription unless kept. */
export function consentStatusHtml(result = {}) {
  if (!result.ok) return `<p class="hint">${esc(result.error || "Consent could not be read.")}</p>`;
  const c = result.consent;
  if (!c) {
    const why = result.allowed && result.allowed.reason ? ` ${esc(result.allowed.reason)}` : "";
    return `<p class="hint">No consent on file for this meeting.${why}</p>`;
  }
  const audio = c.keepAudio ? "the raw audio is kept" : "the raw audio is deleted after transcription";
  return `<p class="hint">Consent on file for ${esc(c.title)}; ${audio}.</p>`;
}

export const specGetMsg = (slug) => ({ type: "spec_get", slug: text(slug) });
export const specCreateMsg = (slug, title) => ({ type: "spec_create", slug: text(slug), title: text(title) });
export const specEditMsg = (slug, requirements, design) => ({
  type: "spec_edit",
  slug: text(slug),
  requirements: String(requirements ?? ""),
  design: String(design ?? ""),
});
export const specApproveMsg = (slug, stage) => ({ type: "spec_approve", slug: text(slug), stage: text(stage) });
export const specListMsg = () => ({ type: "spec_list" });
export const bugbotReviewMsg = () => ({ type: "bugbot_review" });
export const bugbotFixMsg = (finding) => ({ type: "bugbot_fix", finding });
export const securityScanMsg = () => ({ type: "security_scan" });
/** Posting is the owner's confirmed action, so the host needs confirm: true on this message. */
export const securityPostMsg = () => ({ type: "security_scan_post", confirm: true });
export const deployWatchListMsg = () => ({ type: "deploy_watch_list" });
export function deployWatchAddMsg(url, repo) {
  const msg = { type: "deploy_watch_add", url: text(url) };
  if (text(repo)) msg.repo = text(repo);
  return msg;
}
export function consentGiveMsg(input = {}, now = Date.now()) {
  return {
    type: "meeting_consent_give",
    consent: {
      meetingId: text(input.meetingId),
      title: text(input.title),
      acknowledgedAt: now,
      everyoneNotified: input.everyoneNotified === true,
      keepAudio: input.keepAudio === true,
      scope: "local",
    },
  };
}
export const consentStatusMsg = (meetingId) => ({ type: "meeting_consent_status", meetingId: text(meetingId) });
export const consentRevokeMsg = (meetingId) => ({ type: "meeting_consent_revoke", meetingId: text(meetingId) });
