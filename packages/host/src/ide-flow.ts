import { listEditorTabs } from "@iris/adapter-cursor";
import { listAntigravityEditors } from "@iris/adapter-antigravity";

/** Gather real-time IDE flow context (active editor tabs / open IDE windows) without manual @file tagging. */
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
