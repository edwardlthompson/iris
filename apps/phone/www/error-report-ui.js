import { APP_VERSION } from "./app-version.js";
import { closeSheet, openSheet } from "./shell.js";
import {
  issueUrl,
  makeErrorEntry,
  markBannerSeen,
  readErrorLog,
  reportPreview,
  saveErrorEntry,
} from "./error-report.js";

/**
 * The "Report an error" sheet. The user writes what happened (optional). The sheet shows exactly what the GitHub issue
 * will contain, and opens the issue, or copies it, when the user taps a button. Nothing is sent anywhere until then.
 */
export function openErrorReportSheet({ storage = localStorage, platform = navigator.platform || "", onReport } = {}) {
  const recentCount = readErrorLog(storage).filter((e) => e.kind !== "report").length;
  openSheet(
    `<h3>Report an error</h3>` +
      `<p class="hint">Iris opens a GitHub issue with the details filled in. Check it, sign in to GitHub if asked, then press Submit.</p>` +
      `<label class="errReportLabel" for="errReportText">What were you doing?</label>` +
      `<textarea id="errReportText" rows="4" placeholder="Describe what happened (optional)"></textarea>` +
      `<p class="hint">${
        recentCount
          ? `${recentCount} recent error${recentCount === 1 ? "" : "s"} will be included, with names and secrets removed.`
          : "No recent errors are saved. The report still includes your description and the app build."
      }</p>` +
      `<p class="hint">What will be sent:</p>` +
      `<pre id="errReportPreview" class="errReportPreview" tabindex="0"></pre>` +
      `<button type="button" class="opt" data-act="errOpen"><span class="lbl">Open GitHub issue</span></button>` +
      `<button type="button" class="opt" data-act="errCopy"><span class="lbl">Copy details</span></button>` +
      `<p class="hint" id="errReportNote" aria-live="polite"></p>` +
      `<button type="button" class="opt" data-close><span class="lbl">Close</span></button>`,
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  const textarea = sheet.querySelector("#errReportText");
  const preview = sheet.querySelector("#errReportPreview");
  // Built from the text as it is now and the saved errors. Shown as plain text, never as markup.
  const compose = () =>
    reportPreview({
      description: textarea?.value ?? "",
      entries: readErrorLog(storage).filter((e) => e.kind !== "report"),
      version: APP_VERSION,
      platform,
    });
  const refresh = () => {
    if (preview) preview.textContent = compose().text;
  };
  textarea?.addEventListener("input", refresh);
  refresh();
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-act],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) {
      closeSheet();
      return;
    }
    const description = textarea?.value ?? "";
    const note = sheet.querySelector("#errReportNote");
    const report = makeErrorEntry({
      message: description.trim() || "Manual report",
      kind: "report",
      description,
      version: APP_VERSION,
      platform,
    });
    if (report) {
      saveErrorEntry(storage, report);
      onReport?.(report);
    }
    const { title, body, text } = compose();
    if (t.dataset.act === "errOpen") {
      window.open(issueUrl({ title, body }), "_blank", "noopener");
      if (note) note.textContent = "GitHub opened in a new tab. Press Submit there.";
    } else if (t.dataset.act === "errCopy") {
      navigator.clipboard?.writeText(text).then(
        () => {
          if (note) note.textContent = "Copied. Paste it into a new GitHub issue.";
        },
        () => {
          if (note) note.textContent = "This browser would not copy. Use Open GitHub issue instead.";
        },
      );
    }
  };
}

/**
 * Binds the banner above the footer. It shows when an error is caught, and offers to report it. Dismissing or reporting
 * marks it seen, so a restart does not show the same error again.
 */
export function bindErrorBanner({ storage = localStorage, platform = navigator.platform || "", onReport } = {}) {
  const banner = document.getElementById("errorBanner");
  const text = document.getElementById("errorBannerText");
  let current = null;
  const dismiss = () => {
    if (current) markBannerSeen(storage, current);
    current = null;
    if (banner) banner.hidden = true;
  };
  document.getElementById("errorBannerDismiss")?.addEventListener("click", dismiss);
  document.getElementById("errorBannerReport")?.addEventListener("click", () => {
    dismiss();
    openErrorReportSheet({ storage, platform, onReport });
  });
  return {
    show(entry) {
      if (!entry || !banner) return;
      current = entry;
      const preview = String(entry.message || "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (text) text.textContent = preview ? `Iris hit an error (${preview}). Report it?` : "Iris hit an error. Report it?";
      banner.hidden = false;
    },
  };
}
