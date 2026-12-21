import { randomUUID } from "node:crypto";

export type DebugHypothesis = {
  id: string;
  statement: string;
  status: "open" | "confirmed" | "rejected";
  evidence?: string;
};

export type DebugSession = {
  id: string;
  issue: string;
  hypotheses: DebugHypothesis[];
  logs: Array<{ at: number; source: string; message: string }>;
  createdAt: number;
};

const sessions = new Map<string, DebugSession>();

/** Start a structured Debug-mode hypothesis and log-capture session (A-007). */
export function createDebugSession(issue: string): DebugSession {
  const s: DebugSession = {
    id: `dbg-${randomUUID().slice(0, 8)}`,
    issue: String(issue || "").trim(),
    hypotheses: [],
    logs: [],
    createdAt: Date.now(),
  };
  sessions.set(s.id, s);
  if (sessions.size > 25) {
    const oldest = sessions.keys().next().value;
    if (oldest) sessions.delete(oldest);
  }
  return s;
}

export function getDebugSession(id: string): DebugSession | undefined {
  return sessions.get(id);
}

export function recordDebugHypothesis(
  sessionId: string,
  statement: string,
  status: DebugHypothesis["status"] = "open",
  evidence?: string,
): DebugSession | null {
  const s = sessions.get(sessionId);
  if (!s) return null;
  s.hypotheses.push({
    id: `h${s.hypotheses.length + 1}`,
    statement: statement.slice(0, 400),
    status,
    ...(evidence ? { evidence: evidence.slice(0, 800) } : {}),
  });
  return s;
}

export function recordDebugLog(
  sessionId: string,
  source: string,
  message: string,
): DebugSession | null {
  const s = sessions.get(sessionId);
  if (!s) return null;
  s.logs.push({ at: Date.now(), source: source.slice(0, 80), message: message.slice(0, 1000) });
  if (s.logs.length > 200) s.logs.splice(0, s.logs.length - 200);
  return s;
}

export function summarizeDebugSession(id: string): string {
  const s = sessions.get(id);
  if (!s) return `Debug session ${id} not found.`;
  const hyps = s.hypotheses
    .map(
      (h) =>
        `- [${h.status.toUpperCase()}] ${h.id}: ${h.statement}${h.evidence ? ` (${h.evidence})` : ""}`,
    )
    .join("\n");
  return `Debug Session ${s.id}: ${s.issue}\nHypotheses (${s.hypotheses.length}):\n${hyps || "(none)"}\nLogs captured: ${s.logs.length}`;
}
