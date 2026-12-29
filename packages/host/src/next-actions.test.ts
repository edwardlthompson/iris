import { describe, expect, it } from "vitest";
import { computeNextActions } from "./next-actions.js";

describe("computeNextActions (UX-06)", () => {
  it("returns [] ONLY when the project is completely clean", () => {
    expect(
      computeNextActions({
        ciStatus: "success",
        openPrs: 0,
        openDependabotAlerts: 0,
        uncommittedFiles: 0,
        openBuildPlanAgentRows: 0,
        unreleasedCommits: 0,
        pendingChecklistItems: 0,
      }),
    ).toEqual([]);
  });

  it("prioritizes failing CI, open BUILD_PLAN rows, Dependabot, PRs, dirty files and caps at 3", () => {
    const out = computeNextActions({
      ciStatus: "failure",
      openBuildPlanAgentRows: 4,
      openDependabotAlerts: 2,
      openPrs: [{ number: 84, title: "release 1.10.0" }],
      uncommittedFiles: 5,
    });
    expect(out).toHaveLength(3);
    expect(out[0]?.id).toBe("fix-ci");
    expect(out[0]?.kind).toBe("primary");
    expect(out[1]?.id).toBe("continue-plan");
    expect(out[1]?.kind).toBe("secondary");
    expect(out[2]?.id).toBe("fix-dependabot");
  });

  it("suggests cut release when clean except unreleased commits", () => {
    const out = computeNextActions({
      ciStatus: "success",
      openPrs: 0,
      openDependabotAlerts: 0,
      uncommittedFiles: 0,
      openBuildPlanAgentRows: 0,
      unreleasedCommits: 3,
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.id).toBe("cut-release");
    expect(out[0]?.confirm).toBe(true);
  });
});
