export type AutoReviewMeta = {
  status: "auto_approved" | "escalated";
  reason?: string | undefined;
};

/**
 * Extracts Antigravity ACP 1.5.25+ `autoReview` metadata from a session update.
 * Returns null when the update has no autoReview decision.
 */
export function extractAutoReview(update: Record<string, unknown>): AutoReviewMeta | null {
  const raw =
    (update.autoReview as Record<string, unknown> | undefined) ??
    ((update._meta as Record<string, unknown> | undefined)?.autoReview as
      Record<string, unknown> | undefined);
  if (!raw || typeof raw !== "object") return null;
  const decision = String(raw.decision ?? raw.status ?? "").toLowerCase();
  const reason =
    typeof raw.reason === "string" && raw.reason.trim() ? raw.reason.trim() : undefined;
  if (decision === "escalated" || raw.escalated === true) {
    return { status: "escalated", ...(reason ? { reason } : {}) };
  }
  if (decision === "approved" || decision === "auto_approved" || raw.approved === true) {
    return { status: "auto_approved", ...(reason ? { reason } : {}) };
  }
  return null;
}

export function formatAutoReviewLabel(meta: AutoReviewMeta): string {
  if (meta.status === "escalated") {
    return meta.reason ? `Escalated: ${meta.reason}` : "Escalated for review";
  }
  return meta.reason ? `Auto-approved (${meta.reason})` : "Auto-approved";
}
