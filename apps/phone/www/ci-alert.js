/**
 * The phone's line for a finished CI run (GAP-09, decision PK-2). The host sends the branch, the result and the run
 * title, and nothing else. This reads the same fields the Android app reads, so both show the same line. No log text
 * is used.
 */
export function ciAlertCopy(msg = {}) {
  const conclusion = String(msg.conclusion ?? "");
  const result = conclusion === "success" ? "passed" : conclusion === "failure" ? "failed" : "finished";
  const branch = String(msg.branch ?? "").trim();
  const runTitle = String(msg.title ?? "").trim();
  return {
    title: `Iris · CI ${result}${branch ? ` on ${branch}` : ""}`,
    body: runTitle || "A CI run ended.",
  };
}
