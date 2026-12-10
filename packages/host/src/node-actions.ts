import { randomUUID } from "node:crypto";

export type NodeActionKind = "clipboard_read" | "open_url" | "notify";

export interface NodeActionResult {
  ok: boolean;
  data?: string | undefined;
  error?: string | undefined;
}

const pending = new Map<string, (res: NodeActionResult) => void>();
let broadcaster: ((msg: Record<string, unknown>) => void) | null = null;

export function setNodeActionBroadcaster(fn: (msg: Record<string, unknown>) => void): void {
  broadcaster = fn;
}

/** Send a capability request to connected Desktop/Android nodes and await the first response. */
export function requestNodeAction(
  input: { action: NodeActionKind; url?: string; text?: string },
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
    pending.set(id, (res) => {
      clearTimeout(timer);
      pending.delete(id);
      resolve(res);
    });
    broadcastFn({ type: "node_action", id, ...input });
  });
}

export function settleNodeAction(id: string, res: NodeActionResult): boolean {
  const cb = pending.get(id);
  if (!cb) return false;
  cb(res);
  return true;
}
