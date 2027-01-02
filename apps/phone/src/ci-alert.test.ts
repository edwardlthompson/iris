import { describe, expect, it } from "vitest";
import { ciAlertCopy } from "../www/ci-alert.js";

describe("ciAlertCopy: the PWA's CI line matches the Android app's (GAP-09, PK-2)", () => {
  it("says passed for a successful run, on the branch, with the run title", () => {
    expect(ciAlertCopy({ conclusion: "success", branch: "main", title: "CI #42" })).toEqual({
      title: "Iris · CI passed on main",
      body: "CI #42",
    });
  });

  it("says failed for a failed run, and finished for any other result", () => {
    expect(ciAlertCopy({ conclusion: "failure", branch: "feat/x", title: "CI" }).title).toBe(
      "Iris · CI failed on feat/x",
    );
    expect(ciAlertCopy({ conclusion: "cancelled", branch: "main" }).title).toBe(
      "Iris · CI finished on main",
    );
  });

  it("leaves out the branch when the host sends none", () => {
    expect(ciAlertCopy({ conclusion: "success" }).title).toBe("Iris · CI passed");
  });

  it("falls back to a fixed body when the run has no title", () => {
    expect(ciAlertCopy({ conclusion: "success", branch: "main" }).body).toBe("A CI run ended.");
  });

  it("uses only the branch, the result and the run title, never other fields", () => {
    const copy = ciAlertCopy({
      conclusion: "failure",
      branch: "main",
      title: "CI",
      log: "secret token=abc",
    });
    expect(JSON.stringify(copy)).not.toContain("secret");
  });

  it("tolerates a missing message", () => {
    expect(ciAlertCopy()).toEqual({ title: "Iris · CI finished", body: "A CI run ended." });
  });
});
