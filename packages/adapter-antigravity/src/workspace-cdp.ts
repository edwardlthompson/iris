import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function slugAgRepo(name: string): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function matchAntigravityProject(
  projects: Array<{ name: string }>,
  repoName: string,
): number {
  const want = slugAgRepo(repoName);
  if (!want) return -1;
  const exact = projects.findIndex((p) => slugAgRepo(p.name) === want);
  if (exact >= 0) return exact;
  return projects.findIndex((p) => {
    const s = slugAgRepo(p.name);
    return s.length > 0 && (s.startsWith(want) || want.startsWith(s));
  });
}

function findAntigravityExe(): string | null {
  const candidates = [
    join(process.env.LOCALAPPDATA ?? "", "Programs", "antigravity", "Antigravity.exe"),
    join(process.env.LOCALAPPDATA ?? "", "Programs", "Antigravity", "Antigravity.exe"),
    join(process.env.ProgramFiles ?? "", "Antigravity", "Antigravity.exe"),
  ];
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

function launchAntigravityFolder(repoPath: string): boolean {
  if (!repoPath || !existsSync(repoPath)) return false;
  const exe = findAntigravityExe();
  if (!exe) return false;
  try {
    const child = spawn(exe, [repoPath], { detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

async function listAgPages(cdpHttp: string): Promise<Array<{ ws: string; title: string }>> {
  const res = await fetch(`${cdpHttp}/json/list`, { signal: AbortSignal.timeout(1500) }).catch(
    () => null,
  );
  if (!res?.ok) return [];
  const rows = (await res.json()) as Array<{
    type?: string;
    title?: string;
    url?: string;
    webSocketDebuggerUrl?: string;
  }>;
  return rows
    .filter(
      (t) =>
        t.type === "page" &&
        t.webSocketDebuggerUrl &&
        !String(t.url || "").startsWith("data:") &&
        (/antigravity/i.test(t.title || "") || /:7881|:13\d{3}|workbench/i.test(t.url || "")),
    )
    .map((t) => ({ ws: t.webSocketDebuggerUrl!, title: t.title || "Antigravity" }));
}

async function clickProjectNewConversation(
  wsUrl: string,
  repoName: string,
): Promise<{ ok: boolean; detail: string }> {
  const { connectCdp } = await import("@iris/adapter-cursor");
  const s = await connectCdp(wsUrl);
  try {
    const projects = (await s.evaluate(`(() => {
      return [...document.querySelectorAll('[data-testid="project-header-container"]')].map((c) => ({
        name: (c.querySelector('[data-testid="project-header"]')?.innerText || "").trim(),
      }));
    })()`)) as Array<{ name: string }>;
    const idx = Array.isArray(projects) ? matchAntigravityProject(projects, repoName) : -1;
    if (idx < 0) return { ok: false, detail: `project_not_in_sidebar:${repoName}` };
    const clicked = (await s.evaluate(`(() => {
      const c = document.querySelectorAll('[data-testid="project-header-container"]')[${idx}];
      const btn = c?.querySelector('[aria-label="New Conversation in Project"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`)) as boolean;
    if (!clicked) return { ok: false, detail: `new_conv_btn_missing:${projects[idx]?.name}` };
    await sleep(450);
    return { ok: true, detail: `new_conversation:${projects[idx]?.name}` };
  } finally {
    s.close();
  }
}

/** Open the locked repo in Antigravity and start a new conversation in that project before submitting. */
export async function openAntigravityRepoNewChat(opts: {
  repoPath: string;
  repoName: string;
  cdpHttp?: string;
  spawnIde?: boolean;
}): Promise<{ ok: boolean; detail: string }> {
  const cdpHttp = opts.cdpHttp ?? "http://127.0.0.1:9000";
  const pages = await listAgPages(cdpHttp);
  const page =
    pages.find((p) => slugAgRepo(p.title).includes(slugAgRepo(opts.repoName))) ?? pages[0];
  if (page) {
    const first = await clickProjectNewConversation(page.ws, opts.repoName).catch((e) => ({
      ok: false,
      detail: e instanceof Error ? e.message : String(e),
    }));
    if (first.ok) return first;
  }
  if (opts.spawnIde !== false && launchAntigravityFolder(opts.repoPath)) {
    for (let i = 0; i < 10; i++) {
      await sleep(500);
      const next = await listAgPages(cdpHttp);
      const hit =
        next.find((p) => slugAgRepo(p.title).includes(slugAgRepo(opts.repoName))) ?? next[0];
      if (hit) {
        const res = await clickProjectNewConversation(hit.ws, opts.repoName).catch(() => null);
        if (res?.ok) return res;
      }
    }
  }
  return { ok: false, detail: `antigravity_repo_unavailable:${opts.repoName}` };
}
