import { listEditorTabs } from "@iris/adapter-cursor";
import { listAntigravityEditors } from "@iris/adapter-antigravity";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { hasDiagnosticsCheck, runPostEditDiagnostics } from "./pool-diagnostics.js";
import { lockedRepo } from "./workspace-lock.js";

/** Gather real-time IDE flow context (active editor tabs, open IDE windows, and active diagnostics). */
export async function readIdeFlowContext(): Promise<string> {
  const parts: string[] = [];
  const cursorTabs = await listEditorTabs().catch(() => []);
  if (cursorTabs.length) {
    parts.push(
      `Open Cursor tabs: ${cursorTabs
        .slice(0, 12)
        .map((t) => t.label || t.name)
        .join(", ")}`,
    );
    // Run fast diagnostics on the first open source tab so linter/type squiggles reach the model.
    const root = lockedRepo().path;
    for (const t of cursorTabs.slice(0, 3)) {
      const candidate = String(t.name || t.label || "").trim();
      if (!candidate) continue;
      const abs = resolve(root, candidate);
      if (existsSync(abs) && hasDiagnosticsCheck(abs)) {
        const diag = await runPostEditDiagnostics(candidate, abs, root).catch(() => "");
        if (diag.trim()) {
          parts.push(`Active editor diagnostics (${candidate}):\n${diag.trim().slice(0, 1500)}`);
          break;
        }
      }
    }
  }
  const agy = await listAntigravityEditors().catch(() => []);
  if (agy.length) {
    parts.push(
      `Open Antigravity windows: ${agy
        .slice(0, 6)
        .map((w) => w.label || w.name || "window")
        .join(", ")}`,
    );
  }
  return parts.join("\n");
}
