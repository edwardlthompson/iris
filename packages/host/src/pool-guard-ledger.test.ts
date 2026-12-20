import { describe, expect, it } from "vitest";
import { ledgerEntries } from "./pool-guard-ledger.js";
import { checkClaims, verificationState } from "./pool-guard-evidence.js";

const ok = (result: string) => ({ result, failed: false });
const bad = (result: string) => ({ result, failed: true });

describe("ledgerEntries", () => {
  it("records a successful edit with its path", () => {
    const [e] = ledgerEntries(
      1,
      "edit_file",
      JSON.stringify({ path: "src/App.kt" }),
      ok("Edited src/App.kt (1 replacement)."),
    );
    expect(e).toMatchObject({
      seq: 1,
      kind: "write",
      name: "edit_file",
      path: "src/App.kt",
      ok: true,
    });
  });

  it("records a failed edit as not ok, so it is never counted as a change", () => {
    const [e] = ledgerEntries(
      2,
      "edit_file",
      JSON.stringify({ path: "a.kt" }),
      bad("Edit failed: target text was not found"),
    );
    expect(e?.ok).toBe(false);
  });

  it("records a denied command as not ok, so a refused test run is not counted as a pass", () => {
    const [e] = ledgerEntries(
      3,
      "propose_command",
      JSON.stringify({ command: "gradlew test" }),
      ok("Denied"),
    );
    expect(e).toMatchObject({ kind: "command", ok: false, command: "gradlew test" });
  });

  it("records each file a successful patch applied, with consecutive sequence numbers", () => {
    const entries = ledgerEntries(4, "propose_patch", "{}", ok("Applied a.kt, b.kt"));
    expect(entries.map((e) => [e.seq, e.path])).toEqual([
      [4, "a.kt"],
      [5, "b.kt"],
    ]);
  });

  it("does not record reads", () => {
    expect(ledgerEntries(5, "read_file", JSON.stringify({ path: "a.kt" }), ok("x"))).toEqual([]);
  });

  it("survives malformed arguments: the entry has no path, and nothing throws", () => {
    const [e] = ledgerEntries(6, "write_file", "{not json", ok("Wrote a.kt"));
    expect(e).toMatchObject({ kind: "write", path: "" });
  });

  it("feeds the evidence checks: a command run and an edit reported together", () => {
    const ledger = [
      ...ledgerEntries(
        1,
        "edit_file",
        JSON.stringify({ path: "App.kt" }),
        ok("Edited App.kt (1 replacement)."),
      ),
      ...ledgerEntries(
        2,
        "propose_command",
        JSON.stringify({ command: "gradlew test" }),
        ok("BUILD SUCCESSFUL in 9s"),
      ),
    ];
    expect(verificationState(ledger).latest).toBe("pass");
    expect(
      checkClaims("App.kt is fixed. BUILD SUCCESSFUL.", ledger).filter(
        (v) => v.severity === "block",
      ),
    ).toEqual([]);
  });
});
