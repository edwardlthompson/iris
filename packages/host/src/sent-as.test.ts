import { describe, expect, it } from "vitest";
import { routePrompt, type QuotaInput } from "./route-prompt.js";
import { sentAsStep } from "./sent-as.js";

const FULL_QUOTA: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};

describe("sentAsStep", () => {
  it("is nothing when shaping left the user's text as typed", () => {
    const route = {
      sentText: "Reply with exactly one word: pong.",
      shape: { family: "generic" as const, changed: false, added: [] },
    };
    expect(sentAsStep(route, 5)).toBeNull();
  });

  it("carries the sent text and the labels of the sections added, in the order they were added", () => {
    const route = {
      sentText: "Fix the typo.\n\n## Checks\n- Run `pnpm test`.\n\n## Evidence\n- Show the output.",
      shape: {
        family: "claude" as const,
        changed: true,
        added: ["checks" as const, "evidence" as const],
      },
    };
    expect(sentAsStep(route, 5)).toEqual({
      kind: "sent",
      text: route.sentText,
      labels: ["Checks", "Evidence"],
      at: 5,
    });
  });

  it("names every section shaping can add", () => {
    const route = {
      sentText: "Fix it.",
      shape: {
        family: "gpt" as const,
        changed: true,
        added: ["done" as const, "checks" as const, "evidence" as const, "constraints" as const],
      },
    };
    expect(sentAsStep(route, 1)?.labels).toEqual([
      "Done when",
      "Checks",
      "Evidence",
      "Constraints",
    ]);
  });

  it("carries exactly the text routing sent, with every section named", () => {
    const route = routePrompt({
      text: "Fix the typo in the readme title",
      preset: "auto",
      quota: FULL_QUOTA,
      verifyCommands: ["pnpm test"],
    });
    const step = sentAsStep(route, 5);
    expect(step?.text).toBe(route.sentText);
    expect([...(step?.labels ?? [])].sort()).toEqual(
      ["Checks", "Constraints", "Done when", "Evidence"].sort(),
    );
  });
});
