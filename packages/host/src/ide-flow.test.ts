import { describe, expect, it, vi } from "vitest";
import { listEditorTabs } from "@iris/adapter-cursor";
import { listAntigravityEditors } from "@iris/adapter-antigravity";
import { readIdeFlowContext } from "./ide-flow.js";

vi.mock("@iris/adapter-cursor", () => ({
  listEditorTabs: vi.fn(async () => [
    { name: "pool-lsp.ts", label: "pool-lsp.ts" },
    { name: "README.md", label: "" },
  ]),
}));

vi.mock("@iris/adapter-antigravity", () => ({
  listAntigravityEditors: vi.fn(async () => [{ name: "", label: "Antigravity - notes" }]),
}));

// Verifies the open-editor context that goes into the prompt (A-020). Cursor position and linter squiggles
// are not read here: neither is in the adapter.
describe("live editor context: open tabs (A-020)", () => {
  it("lists the open Cursor tabs and the Antigravity windows for the prompt", async () => {
    expect(await readIdeFlowContext()).toBe(
      "Open Cursor tabs: pool-lsp.ts, README.md\nOpen Antigravity windows: Antigravity - notes",
    );
  });

  it("adds nothing when no editor is open", async () => {
    vi.mocked(listEditorTabs).mockResolvedValueOnce([]);
    vi.mocked(listAntigravityEditors).mockResolvedValueOnce([]);
    expect(await readIdeFlowContext()).toBe("");
  });

  it("still reports the Antigravity windows when the Cursor lookup fails", async () => {
    vi.mocked(listEditorTabs).mockRejectedValueOnce(new Error("no debugging port"));
    expect(await readIdeFlowContext()).toBe("Open Antigravity windows: Antigravity - notes");
  });
});
