/**
 * The text the phone shows for a shell monitor notice (A-029): a new output line that holds a monitor's text, or the end of
 * a session that had a monitor. Returns null for a message it does not know. The host sends these as shell_monitor.
 */

/**
 * The shade notice for a background subagent that ended (A-043). The host sends subagent_done with its id, role and
 * status. Returns null for a message it does not know.
 */
export function subagentNotice(msg) {
  if (!msg || msg.type !== "subagent_done") return null;
  const id = String(msg.id ?? "").replace(/[^\w-]/g, "").slice(0, 16);
  if (!id) return null;
  const role = String(msg.role ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 40) || "worker";
  return { title: "Iris subagent", body: `${role} (${id}) ${msg.status === "error" ? "failed" : "finished"}.` };
}

export function monitorNotice(msg) {
  if (!msg || typeof msg !== "object") return null;
  const session = String(msg.sessionId ?? "").replace(/[^\w-]/g, "").slice(0, 16);
  if (!session) return null;
  if (msg.kind === "match") {
    const line = String(msg.line ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .trim()
      .slice(0, 140);
    return { title: "Iris monitor", body: `Shell ${session}: "${line}"` };
  }
  if (msg.kind === "exit") {
    const code = Number(msg.exitCode);
    const known = Number.isInteger(code);
    return {
      title: "Iris monitor",
      body: known && code === 0 ? `Shell ${session} finished (exit 0).` : `Shell ${session} exited with code ${known ? code : "?"}.`,
    };
  }
  return null;
}
