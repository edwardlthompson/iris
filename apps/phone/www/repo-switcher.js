/** Multi-repo switcher model (P8): favorite stars, per-repo preset memory, and active run badges. */
import { closeButtonHtml } from "./close-button.js";
import { sortAlpha } from "./list-sort.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const FAV_KEY = "iris.favoriteRepos";
const PRESET_KEY = "iris.repoPresets";

function defaultStore(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function loadFavoriteRepos(storage) {
  try {
    const raw = defaultStore(storage)?.getItem(FAV_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function toggleFavoriteRepo(repoPath, storage) {
  const key = String(repoPath || "").trim();
  const favs = loadFavoriteRepos(storage);
  if (!key) return favs;
  if (favs.has(key)) favs.delete(key);
  else favs.add(key);
  try {
    defaultStore(storage)?.setItem(FAV_KEY, JSON.stringify([...favs]));
  } catch {
    /* ignore */
  }
  return favs;
}

export function saveRepoPreset(repoPath, preset, storage) {
  if (!repoPath || !preset) return;
  try {
    const st = defaultStore(storage);
    const raw = st?.getItem(PRESET_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[repoPath] = preset;
    st?.setItem(PRESET_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function loadRepoPreset(repoPath, storage) {
  if (!repoPath) return null;
  try {
    const raw = defaultStore(storage)?.getItem(PRESET_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return typeof map?.[repoPath] === "string" ? map[repoPath] : null;
  } catch {
    return null;
  }
}

export function repoFavKey(repo) {
  return String(repo?.path || (repo?.slug ? `github:${repo.slug}` : repo?.name || "")).trim();
}

export function sortReposWithFavorites(repos = [], favs = new Set()) {
  const alpha = sortAlpha(repos || [], (r) => r.name || "");
  const isFav = (r) => {
    const key = repoFavKey(r);
    return Boolean((r.path && favs.has(r.path)) || (key && favs.has(key)));
  };
  return [...alpha.filter(isFav), ...alpha.filter((r) => !isFav(r))];
}

export function repoMenuHtml(repos = [], currentPath = "", { storage } = {}) {
  const favs = loadFavoriteRepos(storage);
  const current = (repos || []).find((r) => r.path && currentPath && r.path === currentPath);
  const currentLabel = current?.name || (currentPath ? currentPath.split(/[\\/]/).pop() : "None selected");
  const starCount = (repos || []).filter((r) => {
    const k = repoFavKey(r);
    return (r.path && favs.has(r.path)) || (k && favs.has(k));
  }).length;
  const subParts = [`Current: ${currentLabel}`, `${(repos || []).length} repos`];
  if (starCount > 0) subParts.push(`${starCount} ★`);
  return (
    `<h3>Repository</h3>` +
    `<button type="button" class="opt" id="repoOpenListBtn" style="flex-direction:column;align-items:flex-start;text-align:left;margin-bottom:10px">` +
    `<span class="lbl">Switch repository ›</span>` +
    `<span class="hint" style="font-size:11px">${esc(subParts.join(" · "))}</span>` +
    `</button>` +
    `<div style="padding-top:10px;border-top:1px solid var(--border,#2a3245)">` +
    `<div class="hint" style="margin-bottom:6px;font-weight:600;text-transform:uppercase;font-size:11px">Current Repo Tools &amp; Rules</div>` +
    `<button type="button" class="opt" data-repo-act="code-intel" style="flex-direction:column;align-items:flex-start;text-align:left"><span class="lbl">Code intelligence</span><span class="hint" style="font-size:11px">Search symbols, references, and diagnostics across this repo.</span></button>` +
    `<button type="button" class="opt" data-repo-act="tools" style="flex-direction:column;align-items:flex-start;text-align:left"><span class="lbl">Repo tools</span><span class="hint" style="font-size:11px">Enable or configure custom tools and MCP servers for this repo.</span></button>` +
    `<button type="button" class="opt" data-repo-act="rules" style="flex-direction:column;align-items:flex-start;text-align:left"><span class="lbl">Repo rules</span><span class="hint" style="font-size:11px">Inspect or edit project-specific coding instructions and rules.</span></button>` +
    `<button type="button" class="opt" data-repo-act="pr-review" style="flex-direction:column;align-items:flex-start;text-align:left"><span class="lbl">PR review comments</span><span class="hint" style="font-size:11px">Pull open pull-request review threads for this repository.</span></button>` +
    `</div>` +
    `${closeButtonHtml()}`
  );
}

export function repoSwitcherHtml(repos = [], currentPath = "", { storage, showBack = false } = {}) {
  const favs = loadFavoriteRepos(storage);
  const sorted = sortReposWithFavorites(repos, favs);
  const rows = sorted
    .map((r) => {
      const cur = r.path && currentPath && r.path === currentPath ? " cur" : "";
      const savedPreset = r.path ? loadRepoPreset(r.path, storage) : null;
      const subParts = [
        r.cloned
          ? r.branch || r.path || ""
          : r.slug
            ? "On GitHub · Tap to clone & switch"
            : "On GitHub, not cloned",
      ];
      if (savedPreset) subParts.push(`Preset: ${savedPreset}`);
      const canClone = !r.cloned && Boolean(r.slug);
      const dis = r.cloned || canClone ? "" : " disabled";
      const dataAttr = canClone
        ? `data-clone-slug="${esc(r.slug)}"`
        : `data-path="${esc(r.path || "")}"`;
      const favKey = repoFavKey(r);
      const fav = Boolean((r.path && favs.has(r.path)) || (favKey && favs.has(favKey)));
      const runBadge = r.busy ? `<span class="uxBadge ok">● Running</span>` : "";
      const starBtn = favKey
        ? `<button type="button" class="uxStarBtn${fav ? " on" : ""}" data-fav-repo="${esc(favKey)}" aria-label="${fav ? "Unpin" : "Pin"} ${esc(r.name)}">${fav ? "★" : "☆"}</button>`
        : "";
      return (
        `<div class="uxRepoRow" data-repo-name="${esc((r.name || "").toLowerCase())}">` +
        starBtn +
        `<button type="button" class="opt${cur} uxRepoPick" ${dataAttr}${dis}>` +
        `<span class="lbl">${esc(r.name)}<span class="sub">${esc(subParts.filter(Boolean).join(" · "))}</span></span>` +
        runBadge +
        `</button></div>`
      );
    })
    .join("");
  const backBtn = showBack
    ? `<button type="button" class="opt uxInlineBtn" id="repoBackBtn" style="flex:none;margin-bottom:6px">← Repo menu</button>`
    : "";
  const toolbar =
    `<div class="uxRow" style="gap:8px;margin:8px 0">` +
    `<input id="repoFilterInput" class="uxInput" placeholder="Filter repos…" aria-label="Filter repos">` +
    `<button type="button" class="opt uxInlineBtn" id="repoNewBtn" style="flex:none">+ New Repo</button>` +
    `</div>` +
    `<div id="repoCreateForm" hidden style="margin:8px 0;padding:10px;border:1px solid var(--border,#2a3245);border-radius:10px">` +
    `<div style="font-weight:600;margin-bottom:6px">Create &amp; Clone New GitHub Repo</div>` +
    `<input id="repoCreateName" class="uxInput" placeholder="repo-name" aria-label="Repository name" style="width:100%;margin-bottom:6px">` +
    `<input id="repoCreateDesc" class="uxInput" placeholder="Description (optional)" aria-label="Description" style="width:100%;margin-bottom:6px">` +
    `<label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-bottom:8px"><input type="checkbox" id="repoCreatePrivate" checked> Private repository</label>` +
    `<div class="uxRow" style="gap:8px"><button type="button" class="opt" id="repoCreateSubmit" style="flex:1">Create &amp; Switch</button><button type="button" class="opt" id="repoCreateCancel" style="flex:none">Cancel</button></div>` +
    `</div>`;
  return `${backBtn}<h3>Switch repository</h3>${toolbar}${rows || "<p class='hint'>No local repos.</p>"}${closeButtonHtml()}`;
}
