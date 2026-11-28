import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { connectCdp, listWorkbenchTargets, pickAgentsTarget } from "./cdp.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function slugRepo(name: string): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function matchCursorProjectRow(rows: string[], repoName: string): number {
  const want = slugRepo(repoName);
  if (!want) return -1;
  const exact = rows.findIndex((r) => slugRepo(r) === want);
  if (exact >= 0) return exact;
  return rows.findIndex((r) => {
    const s = slugRepo(r);
    return s.length > 0 && (s.startsWith(want) || want.startsWith(s));
  });
}

function findCursorExe(): string | null {
  const candidates = [
    join(process.env.LOCALAPPDATA ?? "", "Programs", "cursor", "Cursor.exe"),
    join(process.env.ProgramFiles ?? "", "Cursor", "Cursor.exe"),
  ];
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

function launchCursorFolder(repoPath: string): boolean {
  if (!repoPath || !existsSync(repoPath)) return false;
  const exe = findCursorExe();
  if (!exe) return false;
  try {
    const child = spawn(exe, [repoPath], { detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

async function clickNewAgentForRepo(
  wsUrl: string,
  repoName: string,
): Promise<{ ok: boolean; detail: string }> {
  const s = await connectCdp(wsUrl);
  try {
    await s.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    const rows = (await s.evaluate(`(() => {
      return [...document.querySelectorAll('button[aria-label="New Agent"]')].map((b) => {
        let p = b.parentElement;
        let label = "";
        for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
          const t = (p.innerText || "").trim().split("\\n")[0].trim();
          if (t) { label = t; break; }
        }
        return label;
      });
    })()`)) as string[];
    const idx = Array.isArray(rows) ? matchCursorProjectRow(rows, repoName) : -1;
    if (idx >= 0) {
      await s.evaluate(`(() => {
        const b = document.querySelectorAll('button[aria-label="New Agent"]')[${idx}];
        if (!b) return false;
        b.scrollIntoView({ block: "nearest" });
        b.click();
        return true;
      })()`);
      await sleep(350);
      return { ok: true, detail: `new_agent:${rows[idx]}` };
    }
    const clickedGeneric = (await s.evaluate(`(() => {
      const btn = [...document.querySelectorAll('button,[role=button],div.ui-sidebar-menu-button-trigger')].find((e) => {
        const t = ((e.getAttribute("aria-label") || "") + " " + (e.innerText || "")).trim();
        return /^New (Chat|Agent)$/i.test(t);
      });
      if (!btn) return false;
      btn.click();
      return true;
    })()`)) as boolean;
    if (clickedGeneric) {
      await sleep(350);
      return { ok: true, detail: "generic_new_chat" };
    }
    return { ok: false, detail: `repo_not_in_sidebar:${repoName}` };
  } finally {
    s.close();
  }
}

/** Open the locked repo in Cursor and start a fresh chat in that window before submitting. */
export async function openCursorRepoNewChat(opts: {
  repoPath: string;
  repoName: string;
  cdpHttp?: string;
  spawnIde?: boolean;
}): Promise<{ ok: boolean; detail: string }> {
  const cdpHttp = opts.cdpHttp ?? "http://127.0.0.1:9222";
  const targets = await listWorkbenchTargets(cdpHttp).catch(() => []);
  const matchingWindow = targets.find((t) => slugRepo(t.title).includes(slugRepo(opts.repoName)));
  const agentsWindow = pickAgentsTarget(targets);
  const chosen = matchingWindow ?? agentsWindow;
  if (chosen) {
    const first = await clickNewAgentForRepo(chosen.ws, opts.repoName).catch((e) => ({
      ok: false,
      detail: e instanceof Error ? e.message : String(e),
    }));
    if (first.ok && (!first.detail.startsWith("generic") || matchingWindow)) return first;
  }
  if (opts.spawnIde !== false && launchCursorFolder(opts.repoPath)) {
    for (let i = 0; i < 8; i++) {
      await sleep(500);
      const next = await listWorkbenchTargets(cdpHttp).catch(() => []);
      const hit =
        next.find((t) => slugRepo(t.title).includes(slugRepo(opts.repoName))) ??
        pickAgentsTarget(next);
      if (hit) {
        const res = await clickNewAgentForRepo(hit.ws, opts.repoName).catch(() => null);
        if (res?.ok) return res;
      }
    }
  }
  return { ok: false, detail: `cursor_repo_unavailable:${opts.repoName}` };
}
