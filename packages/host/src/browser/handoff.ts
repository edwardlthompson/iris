import { randomUUID } from "node:crypto";

export type SignInHandoff = {
  id: string;
  botId: string;
  url: string;
  reason: string;
  status: "pending" | "completed" | "cancelled";
  createdAt: number;
};

const handoffs = new Map<string, SignInHandoff>();

/** Pauses a browser bot when a site asks for login/2FA/CAPTCHA so the owner can sign in. */
export function requestSignInHandoff(botId: string, url: string, reason: string): SignInHandoff {
  const item: SignInHandoff = {
    id: randomUUID().slice(0, 8),
    botId,
    url,
    reason: reason || "Site requires human sign-in.",
    status: "pending",
    createdAt: Date.now(),
  };
  handoffs.set(item.id, item);
  return item;
}

export function completeSignInHandoff(id: string): SignInHandoff | null {
  const item = handoffs.get(id);
  if (!item) return null;
  item.status = "completed";
  return item;
}

export function cancelSignInHandoff(id: string): SignInHandoff | null {
  const item = handoffs.get(id);
  if (!item) return null;
  item.status = "cancelled";
  return item;
}

export function listPendingHandoffs(botId?: string): SignInHandoff[] {
  return [...handoffs.values()].filter(
    (h) => h.status === "pending" && (!botId || h.botId === botId),
  );
}
