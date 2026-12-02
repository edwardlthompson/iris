/**
 * Update checker rules, with no I/O: version compare, which release asset fits this device,
 * when to check, when to ask, and when the one-time donate note shows.
 */
import { RELEASE_REPO, RELEASES_URL } from "./app-version.js";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Release downloads may only come from this repo's GitHub releases. */
export const DOWNLOAD_PREFIX = `https://github.com/${RELEASE_REPO}/releases/download/`;

/** "v1.2.3" or "1.2.3" (any suffix after the patch number is ignored) → [1, 2, 3]. Null when it is not a version. */
export function parseVersion(text) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(text ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Positive when a is newer than b, negative when older, 0 when equal or either is not a version. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/**
 * Which build this is: "windows" or "linux" (the desktop app), "android" (the Android app), or "web"
 * (the page in a browser, which updates with the host and has nothing to install).
 */
export function platformOf({ tauri = false, capacitor = false, userAgent = "" } = {}) {
  if (capacitor) return "android";
  if (tauri) return /windows/i.test(userAgent) ? "windows" : "linux";
  return "web";
}

const ASSET_PATTERNS = {
  windows: /^[\w.-]+-setup\.exe$/i,
  linux: /^[\w.-]+\.AppImage$/i,
  android: /^[\w.-]+\.apk$/i,
};

/** True when name is a plain file name and url is that file in this repo's release downloads. */
export function trustedAsset(url, name) {
  if (typeof url !== "string" || typeof name !== "string") return false;
  if (!/^[\w.-]{1,120}$/.test(name)) return false;
  if (!url.startsWith(DOWNLOAD_PREFIX) || !url.endsWith(`/${name}`)) return false;
  return /^[\w./-]+$/.test(url.slice(DOWNLOAD_PREFIX.length));
}

/** The installer in this release for the platform, or null. Debug, unsigned and stub builds are skipped. */
export function pickAsset(assets, platform) {
  const pattern = ASSET_PATTERNS[platform];
  if (!pattern || !Array.isArray(assets)) return null;
  const found = assets.find(
    (a) =>
      pattern.test(a?.name ?? "") &&
      !/debug|unsigned|stub/i.test(a.name) &&
      trustedAsset(a.browser_download_url, a.name),
  );
  return found ? { name: found.name, url: found.browser_download_url, size: Number(found.size) || 0 } : null;
}

/**
 * The update a GitHub "latest release" answer offers this device, or null when it is not newer.
 * asset is null when the release has no installer for this platform; the release page still opens.
 */
export function releaseUpdate(release, current, platform) {
  if (!release || release.draft || release.prerelease) return null;
  const version = parseVersion(release.tag_name);
  if (!version || compareVersions(release.tag_name, current) <= 0) return null;
  const page =
    typeof release.html_url === "string" && release.html_url.startsWith(`${RELEASES_URL}/`)
      ? release.html_url
      : RELEASES_URL;
  return { version: version.join("."), page, asset: pickAsset(release.assets, platform) };
}

/** A check is due when there has been none, the clock went backwards, or 24 hours have passed. */
export function checkDue(lastCheck, now) {
  const last = Number(lastCheck);
  return !Number.isFinite(last) || last <= 0 || now < last || now - last >= DAY_MS;
}

/** Ask about this update unless "Later" was tapped for the same version in the last 24 hours. */
export function shouldOffer(update, snooze, now) {
  if (!update) return false;
  if (!snooze || snooze.version !== update.version) return true;
  return !(now - Number(snooze.at) < DAY_MS && now >= Number(snooze.at));
}

/**
 * The one-time donate note after an update.
 * - seen: the version the note was last settled for (null before this feature ran on the device).
 * - installing: the version the in-app updater started installing (null when none).
 * - paired: the device was already set up, so a missing "seen" means it came from an older build.
 * Returns { show, record }: record is the version to store as seen ("" for nothing to store).
 */
export function donateNote({ current, seen = null, installing = null, paired = false }) {
  if (seen === current) return { show: false, record: "" };
  if (seen) return { show: compareVersions(current, seen) > 0, record: current };
  const upgraded = installing === current || paired;
  return { show: upgraded, record: current };
}
