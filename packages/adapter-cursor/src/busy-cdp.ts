import { connectCdp } from "./cdp.js";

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

/** True while an Agent composer on this CDP port (Cursor 9222 or Antigravity 9000) is actively running. */
export async function cdpAgentBusy(port: number): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const pages = (await res.json()) as Array<{
      type?: string;
      url?: string;
      webSocketDebuggerUrl?: string;
    }>;
    const page = pages.find(
      (p) =>
        p.type === "page" && p.webSocketDebuggerUrl && !String(p.url || "").startsWith("data:"),
    );
    if (!page?.webSocketDebuggerUrl) return false;
    const session = await connectCdp(page.webSocketDebuggerUrl);
    try {
      return (await session.evaluate(BUSY)) === true;
    } finally {
      session.close();
    }
  } catch {
    return false;
  }
}

/** True while Cursor's Agent composer shows Stop or Running. */
export async function cursorAgentBusy(): Promise<boolean> {
  return cdpAgentBusy(9222);
}

export interface CdpWindowBusy {
  title: string;
  busy: boolean;
  activity: string | null;
}

const WINDOW_STATUS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const tail = [...document.querySelectorAll('.agent-transcript-tail-status')].find(vis);
  const text = tail ? String(tail.innerText || '').trim().split(/\r?\n/)[0] : '';
  return text ? text.slice(0, 140) : null;
})()`;

/** Per-window busy state for every Cursor workbench page on this CDP port (one entry per window). */
export async function cdpBusyWindows(port: number): Promise<CdpWindowBusy[]> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const pages = (await res.json()) as Array<{
      type?: string;
      title?: string;
      url?: string;
      webSocketDebuggerUrl?: string;
    }>;
    const targets = pages.filter(
      (p) =>
        p.type === "page" &&
        p.webSocketDebuggerUrl &&
        /workbench/i.test(p.url || "") &&
        !String(p.url || "").startsWith("data:"),
    );
    return await Promise.all(
      targets.map(async (p) => {
        const title = p.title || "Cursor";
        try {
          const session = await connectCdp(p.webSocketDebuggerUrl!, 1500);
          try {
            const busy = (await session.evaluate(BUSY)) === true;
            const activity = busy
              ? ((await session.evaluate(WINDOW_STATUS)) as string | null)
              : null;
            return { title, busy, activity: activity || null };
          } finally {
            session.close();
          }
        } catch {
          return { title, busy: false, activity: null };
        }
      }),
    );
  } catch {
    return [];
  }
}
