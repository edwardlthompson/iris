/**
 * Answers a phone request to focus an editor tab. A closed window gets an error reply.
 * It never throws, because a throw here leaves the phone waiting with no answer.
 */
export type EditorFocusDeps = {
  focus: (leg: string | undefined, name: string) => Promise<unknown>;
  list: (leg: string | undefined) => Promise<unknown[]>;
};

export type EditorFocusReply =
  | { type: "editors"; tabs: unknown[]; focused: string | null }
  | { type: "error"; reason: "editor_focus_failed"; detail: string };

export async function editorFocusReply(
  leg: string | undefined,
  name: string,
  deps: EditorFocusDeps,
): Promise<EditorFocusReply> {
  try {
    const ok = await deps.focus(leg, name);
    const tabs = await deps.list(leg);
    return { type: "editors", tabs, focused: ok ? name : null };
  } catch (err) {
    return {
      type: "error",
      reason: "editor_focus_failed",
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}
