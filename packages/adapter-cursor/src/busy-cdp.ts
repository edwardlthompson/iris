import { connectCdp, type CdpSession } from "./cdp.js";

/** One probe waits at most this long for a target to answer. */
const CDP_TIMEOUT_MS = 2000;
/** Connecting to a target waits at most this long. */
const CONNECT_TIMEOUT_MS = 1500;
/** The target list of a debug port must come back quickly. */
const LIST_TIMEOUT_MS = 1500;
/** A target that refuses or ignores a probe is left alone this long, so its unanswered sockets cannot pile up. */
const COOL_DOWN_MS = 60_000;

const BUSY = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  if ([...document.querySelectorAll('.composer-button-area .codicon-debug-stop, .send-with-mode .codicon-debug-stop')].some(vis)) return true;
  if ([...document.querySelectorAll('[data-testid="input-cancel-button"]')].some(vis)) return true;
  if ([...document.querySelectorAll('button[aria-label]')].some((e) => {
    if (!vis(e)) return false;
    const aria = e.getAttribute('aria-label') || '';
    return /^(Stop generation|Stop(\\s|$| Ctrl)|Cancel\\s*\\()/i.test(aria) || /agent is running/i.test(aria);
  })) return true;
  if ([...document.querySelectorAll('.agent-transcript-tail-status')].some((e) => {
    if (!vis(e)) return false;
    return /\\bRunning\\b/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || ''));
  })) return true;
  const agTurns = [...document.querySelectorAll('[data-testid="agent-response"]')].filter(vis);
  const lastTurn = agTurns[agTurns.length - 1];
  if (lastTurn && /^\\s*Agent working\\b/i.test(lastTurn.innerText || '')) return true;
  return false;
})()`;

const WINDOW_STATUS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const tail = [...document.querySelectorAll('.agent-transcript-tail-status')].find(vis);
  const text = tail ? String(tail.innerText || '').trim().split(/\r?\n/)[0] : '';
  return text ? text.slice(0, 140) : null;
})()`;

export interface CdpWindowBusy {
  title: string;
  busy: boolean;
  activity: string | null;
}

interface ListedTarget {
  type?: string;
  title?: string;
  url?: string;
  webSocketDebuggerUrl?: string;
}

/** One reusable socket per debug target, and when to stop trying a target that has failed. */
interface TargetLink {
  session: Promise<CdpSession> | null;
  coolUntil: number;
}

const links = new Map<string, TargetLink>();

function linkFor(url: string): TargetLink {
  let link = links.get(url);
  if (!link) {
    link = { session: null, coolUntil: 0 };
    links.set(url, link);
  }
  return link;
}

function withTimeout<T>(call: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("CDP call timed out")), ms);
    call.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Runs one busy probe on a target, over a socket that stays open between probes. A target that refuses to
 * connect or does not answer is dropped and left alone for a minute. A page that has simply closed its socket
 * is reconnected at once.
 */
async function probe(url: string, expression: string): Promise<unknown> {
  const link = linkFor(url);
  if (Date.now() < link.coolUntil) throw new Error("CDP target is cooling down");
  if (!link.session) link.session = connectCdp(url, CONNECT_TIMEOUT_MS);
  let session: CdpSession;
  try {
    session = await link.session;
  } catch (error) {
    link.session = null;
    link.coolUntil = Date.now() + COOL_DOWN_MS;
    throw error;
  }
  if (!session.isOpen()) {
    link.session = null;
    throw new Error("CDP session closed");
  }
  try {
    return await withTimeout(session.evaluate(expression), CDP_TIMEOUT_MS);
  } catch (error) {
    link.session = null;
    link.coolUntil = Date.now() + COOL_DOWN_MS;
    session.close();
    throw error;
  }
}

async function listTargets(port: number): Promise<ListedTarget[]> {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
  });
  if (!res.ok) return [];
  return (await res.json()) as ListedTarget[];
}

/** True while an Agent composer on this CDP port (Cursor 9222 or Antigravity 9000) is actively running. */
export async function cdpAgentBusy(port: number): Promise<boolean> {
  try {
    const page = (await listTargets(port)).find(
      (p) =>
        p.type === "page" && p.webSocketDebuggerUrl && !String(p.url || "").startsWith("data:"),
    );
    if (!page?.webSocketDebuggerUrl) return false;
    return (await probe(page.webSocketDebuggerUrl, BUSY)) === true;
  } catch {
    return false;
  }
}

/** True while Cursor's Agent composer shows Stop or Running. */
export async function cursorAgentBusy(): Promise<boolean> {
  return cdpAgentBusy(9222);
}

/** Per-window busy state for every Cursor workbench page on this CDP port (one entry per window). */
export async function cdpBusyWindows(port: number): Promise<CdpWindowBusy[]> {
  let listed: ListedTarget[];
  try {
    listed = await listTargets(port);
  } catch {
    return [];
  }
  const targets = listed.filter(
    (p) =>
      p.type === "page" &&
      p.webSocketDebuggerUrl &&
      /workbench/i.test(p.url || "") &&
      !String(p.url || "").startsWith("data:"),
  );
  return Promise.all(
    targets.map(async (p) => {
      const title = p.title || "Cursor";
      const url = p.webSocketDebuggerUrl ?? "";
      try {
        const busy = (await probe(url, BUSY)) === true;
        const activity = busy ? ((await probe(url, WINDOW_STATUS)) as string | null) : null;
        return { title, busy, activity: activity || null };
      } catch {
        return { title, busy: false, activity: null };
      }
    }),
  );
}
