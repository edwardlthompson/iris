/**
 * Decoupled UI card view-models for tool-call cards & retry/branch actions (INSP-29).
 * Inspired by `assistant-ui/assistant-ui` and `CopilotKit/CopilotKit`.
 */

export type ToolCardModel = {
  id: string;
  toolName: string;
  state: "pending" | "running" | "ok" | "error";
  label: string;
  elapsedMs?: number | undefined;
};

export function formatToolCardSummary(card: ToolCardModel): string {
  const icon =
    card.state === "ok" ? "✓" : card.state === "error" ? "✗" : card.state === "running" ? "…" : "○";
  const time = card.elapsedMs !== undefined ? ` (${Math.round(card.elapsedMs)}ms)` : "";
  return `${icon} ${card.toolName}: ${card.label}${time}`;
}

export function buildMessageActionPayload(
  action: "retry" | "branch" | "edit_confirm",
  messageId: string,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return { type: "bot_message_action", action, messageId, ...(extra ?? {}) };
}
