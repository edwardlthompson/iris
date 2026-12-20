import { describe, expect, it } from "vitest";
import { workflowResultSheetHtml, workflowRunMessage } from "../www/workflow-model.js";

describe("workflow canvas on the phone (A-042)", () => {
  it("asks the host to run a saved workflow by its id", () => {
    expect(workflowRunMessage("wf-1700000000000")).toEqual({
      type: "workflow_run",
      id: "wf-1700000000000",
    });
  });

  it("drops characters that are not part of an id, and refuses an empty id", () => {
    expect(workflowRunMessage("../../etc/x")).toEqual({ type: "workflow_run", id: "....etcx" });
    expect(workflowRunMessage("")).toBeNull();
    expect(workflowRunMessage(undefined)).toBeNull();
  });

  it("shows the last step's output when a workflow ran", () => {
    const html = workflowResultSheetHtml({
      type: "workflow_run_result",
      ok: true,
      id: "wf-1",
      steps: [
        { id: "n1", output: "fetched" },
        { id: "n2", output: "Summary: 3 commits" },
      ],
    });
    expect(html).toContain("Workflow ran (2 steps).");
    expect(html).toContain("Summary: 3 commits");
    expect(html).not.toContain("fetched");
  });

  it("says so when the workflow has no steps, and when it was not found", () => {
    expect(workflowResultSheetHtml({ type: "workflow_run_result", ok: true, steps: [] })).toContain(
      "It has no steps.",
    );
    expect(
      workflowResultSheetHtml({
        type: "workflow_run_result",
        ok: false,
        error: "Workflow not found.",
      }),
    ).toContain("Workflow not run: Workflow not found.");
  });

  it("escapes the output, so a page's markup is never read as HTML", () => {
    const html = workflowResultSheetHtml({
      type: "workflow_run_result",
      ok: true,
      steps: [{ id: "n1", output: "<img src=x onerror=alert(1)>" }],
    });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("returns nothing for a message that is not a run result", () => {
    expect(workflowResultSheetHtml({ type: "workflow_list_result", workflows: [] })).toBeNull();
    expect(workflowResultSheetHtml(null)).toBeNull();
  });
});
