/** Updates that end the message being written: the agent acted or thought between two messages. */
const ENDS_MESSAGE = new Set([
  "agent_thought_chunk",
  "user_message_chunk",
  "tool_call",
  "tool_call_update",
  "plan",
]);

/**
 * Builds one turn's reply from the agent's streamed updates. Chunks of one message join with no gap.
 * A tool call, a thought, a plan or a new message id ends the message, so the next text starts a new
 * paragraph instead of running into the sentence before it.
 */
export class MessageText {
  private readonly finished: string[] = [];
  private current: { id: string | null; text: string } | null = null;
  private lastId: string | null = null;

  /** Feeds one session update, in the order the agent sent it. Updates with no reply text are ignored. */
  add(update: Record<string, unknown>): void {
    const kind = typeof update.sessionUpdate === "string" ? update.sessionUpdate : "";
    if (kind === "agent_message_chunk") {
      const chunk = (update.content as { text?: unknown } | null | undefined)?.text;
      if (typeof chunk !== "string" || chunk === "") return;
      const id = typeof update.messageId === "string" ? update.messageId : null;
      if (this.current && id !== null && this.current.id !== null && id !== this.current.id) {
        this.endMessage();
      }
      if (!this.current) this.current = { id, text: "" };
      if (this.current.id === null) this.current.id = id;
      if (id !== null) this.lastId = id;
      this.current.text += chunk;
      return;
    }
    if (ENDS_MESSAGE.has(kind)) this.endMessage();
  }

  /** The id of the newest message the agent wrote this turn: where a branch from this reply stops. Null when none. */
  messageId(): string | null {
    return this.lastId;
  }

  /** The reply so far. Paragraphs that are only whitespace are left out. */
  text(): string {
    const parts = this.current ? [...this.finished, this.current.text] : this.finished;
    return parts.filter((part) => part.trim() !== "").join("\n\n");
  }

  private endMessage(): void {
    if (this.current) this.finished.push(this.current.text);
    this.current = null;
  }
}
