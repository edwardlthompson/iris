import { beforeEach, describe, expect, it } from "vitest";
import {
  agentStreamItems,
  applyAgentEvents,
  renderStreamItem,
  resetAgentStream,
} from "../www/agent-stream.js";

const at = Date.now();

describe("sent as line", () => {
  beforeEach(() => resetAgentStream());

  it("adds the text the model was sent as its own item", () => {
    applyAgentEvents([
      {
        kind: "sent",
        text: "Fix the typo.\n\n## Checks\n- Run `pnpm test`.",
        labels: ["Checks"],
        at,
      },
    ]);
    const [sent] = agentStreamItems();
    expect(sent.kind).toBe("sent");
    expect(sent.text).toContain("## Checks");
    expect(sent.labels).toEqual(["Checks"]);
  });

  it("draws a collapsed Sent as line that names the sections, with the text escaped", () => {
    applyAgentEvents([
      {
        kind: "sent",
        text: "Fix <b>it</b>.\n\n## Checks",
        labels: ["Checks", "Evidence"],
        at,
      },
    ]);
    const html = renderStreamItem(agentStreamItems()[0]);
    expect(html).toContain("<details");
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toContain("Sent as · Checks, Evidence");
    expect(html).toContain("Fix &lt;b&gt;it&lt;/b&gt;.");
    expect(html).not.toContain("<b>it</b>");
  });
});
