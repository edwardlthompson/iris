/** Where a paired phone can load a newer UI than the one baked into the app. */

export const UI_REPO = "edwardlthompson/iris";
export const UI_COMMIT_URL = `https://api.github.com/repos/${UI_REPO}/commits/main`;

/** The UI number in an app-version.js file, or null when the file is not one. */
export function uiVersionIn(source) {
  const m = /UI_VERSION\s*=\s*(\d+)/.exec(String(source || ""));
  return m ? Number(m[1]) : null;
}

/** A full commit sha from the GitHub commit answer, or null. */
export function commitShaIn(body) {
  try {
    const sha = JSON.parse(String(body || "")).sha;
    return /^[0-9a-f]{40}$/i.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/**
 * The published UI for one commit. A branch name is refused so the app cannot be sent to a moving address.
 */
export function publicUiOrigin(sha) {
  if (!/^[0-9a-f]{40}$/i.test(sha || "")) return null;
  return `https://cdn.jsdelivr.net/gh/${UI_REPO}@${sha}/apps/phone/www`;
}

/** The page to open for an origin. The published copy has no directory index. */
export function uiPage(origin) {
  const base = String(origin || "").replace(/\/$/, "");
  if (base.includes("cdn.jsdelivr.net")) return `${base}/index.html`;
  return `${base}/`;
}

/**
 * Where a paired phone can load the computer's live UI. Loopback covers a USB link.
 * The saved host socket covers a phone on the same network.
 */
export function liveUiOrigins(wsUrl) {
  const origins = ["http://127.0.0.1:8787"];
  try {
    const u = new URL(String(wsUrl || "").replace(/^ws/i, "http"));
    const host = u.hostname;
    if (host && host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]") {
      origins.push(`http://${host}:8787`);
    }
  } catch {
    /* the saved socket is not a URL */
  }
  return origins;
}

/** The origin whose UI number is newer than the copy on screen, or null. Ties keep the earlier row. */
export function pickNewerUi(bundled, found) {
  let best = null;
  for (const row of found || []) {
    if (!row?.origin || !Number.isFinite(row.ui) || row.ui <= bundled) continue;
    if (!best || row.ui > best.ui) best = row;
  }
  return best ? best.origin : null;
}

/** Reads one UI file, or throws. Stops after 2.5 seconds so a dead address cannot hold the app. */
export async function fetchUiText(url, fetchImpl = globalThis.fetch) {
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), 2500);
  try {
    const res = await fetchImpl(url, {
      cache: "no-store",
      signal: ctl?.signal,
      headers: { Accept: "application/json, text/plain, */*" },
    });
    if (!res?.ok) throw new Error("ui fetch failed");
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** The computer that answered, even when its UI number matches the baked copy. Ties keep the earlier row. */
function pickAnsweredUi(found) {
  let best = null;
  for (const row of found || []) {
    if (!row?.origin || !Number.isFinite(row.ui)) continue;
    if (!best || row.ui > best.ui) best = row;
  }
  return best ? best.origin : null;
}

/**
 * The UI to open instead of the baked copy. A computer that answers wins, so edits show
 * without a new app build. The published copy is used only when that computer is down and its number is newer.
 */
export async function newerLiveOrigin(bundled, wsUrl, fetchText) {
  const read = typeof fetchText === "function" ? fetchText : fetchUiText;
  const computer = (
    await Promise.all(
      liveUiOrigins(wsUrl).map(async (origin) => {
        try {
          const ui = uiVersionIn(await read(`${origin}/app-version.js?t=${Date.now()}`));
          return ui == null ? null : { origin, ui };
        } catch {
          return null;
        }
      }),
    )
  ).filter(Boolean);
  const live = pickAnsweredUi(computer);
  if (live) return live;
  try {
    const sha = commitShaIn(await read(UI_COMMIT_URL));
    const origin = publicUiOrigin(sha);
    if (!origin) return null;
    const ui = uiVersionIn(await read(`${origin}/app-version.js`));
    return pickNewerUi(bundled, ui == null ? [] : [{ origin, ui }]);
  } catch {
    return null;
  }
}
