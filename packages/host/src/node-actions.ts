import { randomUUID } from "node:crypto";

/** Device node kinds an agent can target. "any" broadcasts to the first responder. */
export type NodePlatform = "android" | "desktop" | "any";

export type NodeActionKind =
  | "clipboard_read"
  | "open_url"
  | "notify"
  | "focus_window"
  | "active_window"
  | "launch_app"
  | "tile_windows"
  | "node_capabilities"
  | "ui_click"
  | "ui_fill"
  | "ui_extract"
  | "ui_snapshot";

export interface NodeActionResult {
  ok: boolean;
  data?: string | undefined;
  error?: string | undefined;
}

const pending = new Map<
  string,
  { target?: NodePlatform | undefined; cb: (res: NodeActionResult) => void }
>();
let broadcaster: ((msg: Record<string, unknown>) => void) | null = null;

export function setNodeActionBroadcaster(fn: (msg: Record<string, unknown>) => void): void {
  broadcaster = fn;
}

/** Send a capability request to connected Desktop/Android nodes and await the first response. */
export function requestNodeAction(
  input: {
    action: NodeActionKind;
    url?: string;
    text?: string;
    selector?: string;
    target?: NodePlatform;
  },
  broadcastFn = broadcaster,
  timeoutMs = 6_000,
): Promise<NodeActionResult> {
  if (!broadcastFn) {
    return Promise.resolve({ ok: false, error: "No connected device node available." });
  }
  const id = randomUUID().slice(0, 8);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, error: "No connected node responded in time." });
    }, timeoutMs);
    pending.set(id, {
      target: input.target,
      cb: (res) => {
        clearTimeout(timer);
        pending.delete(id);
        resolve(res);
      },
    });
    broadcastFn({ type: "node_action", id, ...input });
  });
}

export function settleNodeAction(id: string, res: NodeActionResult): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  if (!res.ok && res.error === "Unsupported action" && entry.target && entry.target !== "any") {
    return false;
  }
  entry.cb(res);
  return true;
}
