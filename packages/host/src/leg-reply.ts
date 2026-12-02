/**
 * The reply of a leg that does not stream its text (Cursor, Antigravity, the pool), as one step of the
 * Live view. The whole reply goes in: the Live view never cuts a reply short.
 */
export type LegReplyEvent = { kind: "thought"; part: "text"; text: string; at: number };

export function legReplyEvent(text: string, at: number): LegReplyEvent {
  return { kind: "thought", part: "text", text, at };
}
