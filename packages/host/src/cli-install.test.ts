import { describe, expect, it } from "vitest";
import { CLI_CATALOG } from "./cli-setup-catalog.js";
import { versionAtLeast, type CliToolStatus } from "./cli-setup.js";
import {
  planInstallAll,
  runInstallSteps,
  type InstallDeps,
  type ProgressEvent,
  type PlannedStep,
} from "./cli-install.js";

const status = (id: CliToolStatus["id"], installed: boolean): CliToolStatus => ({
  id,
  installed,
  path: installed ? `C:\\tools\\${id}.exe` : null,
  version: installed ? (id === "antigravity" ? "agy 1.5.28" : "1.0.0") : null,
  warning: null,
});

/** A fake machine. The clock moves only when the code sleeps, so waiting is instant in tests. */
function fakeDeps(
  over: Partial<InstallDeps> & {
    installedBefore?: boolean;
    installedAfter?: boolean;
    signedInAfterPolls?: number;
  } = {},
) {
  let clock = 0;
  const calls: string[] = [];
  let polls = 0;
  // Tools start installed unless a test says otherwise. The install step changes this.
  let installed = over.installedBefore ?? true;
  const deps: InstallDeps = {
    probe: async (id) => {
      calls.push(`probe:${id}`);
      return status(id, installed);
    },
    install: async (entry) => {
      calls.push(`install:${entry.id}`);
      installed = over.installedAfter ?? true;
      return { exitCode: 0, tail: "" };
    },
    isSignedIn: async (entry) => {
      calls.push(`signed-in?:${entry.id}`);
      polls += 1;
      return polls > (over.signedInAfterPolls ?? 1);
    },
    openSignIn: async (entry) => {
      calls.push(`open-sign-in:${entry.id}`);
      return { opened: true, message: "Sign-in window opened." };
    },
    acpCheck: async (entry) => {
      calls.push(`acp:${entry.id}`);
      return { ok: true, detail: "Session created." };
    },
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    signInTimeoutMs: 12_000,
    signInPollMs: 5_000,
    ...over,
  };
  return { deps, calls };
}

const cursor = CLI_CATALOG.find((e) => e.id === "cursor")!;
const agy = CLI_CATALOG.find((e) => e.id === "antigravity")!;

describe("Antigravity sign-in check", () => {
  it("reads the exit code of agy login --status, not an ACP handshake", () => {
    expect(agy.signInCheck).toEqual({ kind: "exit", args: ["login", "--status"] });
    expect(agy.signInArgs).toEqual(["login"]);
    expect(agy.minVersion).toBe("1.5.28");
  });
});

describe("versionAtLeast", () => {
  it("compares the first x.y.z in a version line", () => {
    expect(versionAtLeast("agy 1.5.28", "1.5.28")).toBe(true);
    expect(versionAtLeast("agy 1.5.29", "1.5.28")).toBe(true);
    expect(versionAtLeast("agy 1.6.0", "1.5.28")).toBe(true);
    expect(versionAtLeast("agy 2.0.0", "1.5.28")).toBe(true);
    expect(versionAtLeast("agy 1.5.27", "1.5.28")).toBe(false);
    expect(versionAtLeast("agy 1.4.99", "1.5.28")).toBe(false);
    expect(versionAtLeast(null, "1.5.28")).toBe(false);
    expect(versionAtLeast("no version here", "1.5.28")).toBe(false);
  });
});

describe("planInstallAll", () => {
  it("plans only what is missing, then sign-in and the ACP check for each tool that has them", () => {
    const steps = planInstallAll(
      [status("cursor", true), status("antigravity", false)],
      ["cursor", "antigravity"],
    );
    expect(steps.map((s) => `${s.tool}:${s.kind}`)).toEqual([
      "cursor:sign-in",
      "cursor:self-check",
      "antigravity:install",
      "antigravity:sign-in",
      "antigravity:self-check",
    ]);
  });

  it("leaves out tools that have no automated sign-in or ACP server", () => {
    const steps = planInstallAll([status("gemini", false)], ["gemini"]);
    expect(steps.map((s) => s.kind)).toEqual(["install"]);
  });
});

describe("runInstallSteps", () => {
  it("installs, signs in and checks a missing tool, reporting each step", async () => {
    const { deps, calls } = fakeDeps({ installedAfter: true, signedInAfterPolls: 1 });
    const events: ProgressEvent[] = [];
    const steps: PlannedStep[] = [
      { tool: "antigravity", kind: "install", label: "Install" },
      { tool: "antigravity", kind: "sign-in", label: "Sign in" },
      { tool: "antigravity", kind: "self-check", label: "Check" },
    ];
    const results = await runInstallSteps(steps, deps, (e) => events.push(e), [agy]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(calls).toContain("install:antigravity");
    expect(calls).toContain("open-sign-in:antigravity");
    expect(calls).toContain("acp:antigravity");
    expect(events.some((e) => e.state === "waiting")).toBe(true);
  });

  it("does not open the sign-in window when the person is already signed in", async () => {
    const { deps, calls } = fakeDeps({ signedInAfterPolls: 0 });
    const results = await runInstallSteps(
      [{ tool: "cursor", kind: "sign-in", label: "Sign in" }],
      deps,
      () => {},
      [cursor],
    );
    expect(results[0]).toMatchObject({ ok: true, message: "Already signed in." });
    expect(calls).not.toContain("open-sign-in:cursor");
  });

  it("reports the output of a failed install and skips the rest of that tool's steps", async () => {
    const { deps, calls } = fakeDeps({
      installedBefore: false,
      installedAfter: false,
      install: async () => ({ exitCode: 1, tail: "Access denied" }),
    });
    const results = await runInstallSteps(
      [
        { tool: "antigravity", kind: "install", label: "Install" },
        { tool: "antigravity", kind: "sign-in", label: "Sign in" },
        { tool: "antigravity", kind: "self-check", label: "Check" },
      ],
      deps,
      () => {},
      [agy],
    );
    expect(results[0]).toMatchObject({ ok: false });
    expect(results[0]?.message).toMatch(/Access denied/);
    expect(results[1]).toMatchObject({ ok: false });
    expect(results[1]?.message).toMatch(/did not finish/i);
    expect(calls.some((c) => c.startsWith("acp:"))).toBe(false);
    expect(calls.some((c) => c.startsWith("open-sign-in:"))).toBe(false);
  });

  it("asks for an update instead of opening sign-in when Antigravity is older than 1.5.28", async () => {
    const { deps, calls } = fakeDeps({
      probe: async (id) => ({ ...status(id, true), version: "agy 1.5.27" }),
    });
    const results = await runInstallSteps(
      [{ tool: "antigravity", kind: "sign-in", label: "Sign in" }],
      deps,
      () => {},
      [agy],
    );
    expect(results[0]).toMatchObject({ ok: false });
    expect(results[0]?.message).toMatch(/Update Antigravity CLI to 1\.5\.28 or newer/);
    expect(calls).not.toContain("open-sign-in:antigravity");
  });

  it("gives up on sign-in after the timeout and says how to try again", async () => {
    const { deps } = fakeDeps({ signedInAfterPolls: 1_000 });
    const results = await runInstallSteps(
      [{ tool: "cursor", kind: "sign-in", label: "Sign in" }],
      deps,
      () => {},
      [cursor],
    );
    expect(results[0]).toMatchObject({ ok: false });
    expect(results[0]?.message).toMatch(/did not finish in time/);
  });

  it("reports an ACP check that fails, with its detail", async () => {
    const { deps } = fakeDeps({
      acpCheck: async () => ({ ok: false, detail: "Authentication required" }),
    });
    const results = await runInstallSteps(
      [{ tool: "cursor", kind: "self-check", label: "Check" }],
      deps,
      () => {},
      [cursor],
    );
    expect(results[0]).toMatchObject({ ok: false });
    expect(results[0]?.message).toMatch(/Authentication required/);
  });
});
