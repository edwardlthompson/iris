import { sendJson } from "./control-channel.js";

/** The reply for a message that failed inside the host. The phone shows the detail and stops waiting. */
export type HostErrorReply = { type: "error"; reason: "host_error"; detail: string };

export function hostErrorReply(err: unknown): HostErrorReply {
  return {
    type: "error",
    reason: "host_error",
    detail: err instanceof Error ? err.message : String(err),
  };
}

/** The part of a socket that a reply needs. */
export type ReplySocket = { readonly OPEN: number; readyState: number; send(data: string): void };

/**
 * Wraps a message handler so that a throw becomes a host_error reply. The relay drops a rejected
 * handler without answering, and the phone would wait with no reply.
 */
export function withHostErrorReply<S extends ReplySocket>(
  handle: (ws: S, text: string) => Promise<void>,
): (ws: S, text: string) => Promise<void> {
  return async (ws, text) => {
    try {
      await handle(ws, text);
    } catch (err) {
      if (ws.readyState === ws.OPEN) sendJson(ws, hostErrorReply(err));
    }
  };
}
