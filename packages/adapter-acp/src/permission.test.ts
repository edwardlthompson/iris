import { describe, expect, it } from "vitest";
import { pickPermissionOption, setsRiskyEnv } from "./permission.js";

describe("pickPermissionOption", () => {
  it("takes the once option for each decision, whatever the agent named it", () => {
    const cursor = [
      { optionId: "allow-once", kind: "allow_once" },
      { optionId: "allow-always", kind: "allow_always" },
      { optionId: "reject-once", kind: "reject_once" },
    ];
    expect(pickPermissionOption(cursor, "allow")?.optionId).toBe("allow-once");
    expect(pickPermissionOption(cursor, "reject")?.optionId).toBe("reject-once");

    const antigravity = [
      { optionId: "allow", kind: "allow_once" },
      { optionId: "deny", kind: "reject_once" },
    ];
    expect(pickPermissionOption(antigravity, "allow")?.optionId).toBe("allow");
    expect(pickPermissionOption(antigravity, "reject")?.optionId).toBe("deny");
  });

  it("falls back to the always option only when no once option is offered", () => {
    const onlyAlways = [{ optionId: "always", kind: "allow_always" }];
    expect(pickPermissionOption(onlyAlways, "allow")?.optionId).toBe("always");
    expect(pickPermissionOption(onlyAlways, "reject")).toBeNull();
  });

  it("returns null when nothing matches, so the caller cancels the request", () => {
    expect(pickPermissionOption([], "allow")).toBeNull();
    expect(pickPermissionOption([{ optionId: "x", kind: "other" }], "allow")).toBeNull();
  });

  it("matches common ids when an agent sends no kinds", () => {
    const bare = [{ optionId: "allow" }, { optionId: "reject" }];
    expect(pickPermissionOption(bare, "allow")?.optionId).toBe("allow");
    expect(pickPermissionOption(bare, "reject")?.optionId).toBe("reject");
  });
});

describe("setsRiskyEnv", () => {
  it("finds a risky variable set at the start of a command", () => {
    expect(setsRiskyEnv("PATH=/tmp/bin npm test")).toBe("PATH");
    expect(setsRiskyEnv("export LD_PRELOAD=/x.so ./run")).toBe("LD_PRELOAD");
    expect(setsRiskyEnv("env NODE_OPTIONS=--require=./hook.js node app.js")).toBe("NODE_OPTIONS");
    expect(setsRiskyEnv("FOO=1 DYLD_INSERT_LIBRARIES=/x ls")).toBe("DYLD_INSERT_LIBRARIES");
    expect(setsRiskyEnv("git status; HOME=/tmp git log")).toBe("HOME");
    expect(setsRiskyEnv("GIT_CONFIG_GLOBAL=/x git status")).toBe("GIT_CONFIG_GLOBAL");
    expect(setsRiskyEnv("GIT_SSH_COMMAND='ssh -i k' git pull")).toBe("GIT_SSH_COMMAND");
    expect(setsRiskyEnv("PYTHONPATH=. python3 t.py")).toBe("PYTHONPATH");
    expect(setsRiskyEnv("PYTHONUSERBASE=/tmp pip install x")).toBe("PYTHONUSERBASE");
    expect(setsRiskyEnv("JVM_FLAGS=-javaagent:x.jar ./gradlew test")).toBe("JVM_FLAGS");
  });

  it("ignores ordinary commands and other variables", () => {
    expect(setsRiskyEnv("npm test")).toBeNull();
    expect(setsRiskyEnv("FOO=1 node app.js")).toBeNull();
    expect(setsRiskyEnv("https://example.test/?HOME=1")).toBeNull();
  });

  it("counts a risky-looking argument too, so the check errs toward asking", () => {
    expect(setsRiskyEnv("echo PATH=1")).toBe("PATH");
    expect(setsRiskyEnv("Run: PATH=/x npm test")).toBe("PATH");
  });
});

describe("pickPermissionOption for a command that sets a risky variable", () => {
  const once = { optionId: "allow-once", kind: "allow_once" };
  const always = { optionId: "allow-always", kind: "allow_always" };

  it("never takes the always option, so no prefix rule is saved", () => {
    expect(pickPermissionOption([once, always], "allow", { savesPrefixRule: true })?.optionId).toBe(
      "allow-once",
    );
    expect(pickPermissionOption([always], "allow", { savesPrefixRule: true })).toBeNull();
  });

  it("is unchanged for a command that sets no risky variable", () => {
    expect(pickPermissionOption([always], "allow")?.optionId).toBe("allow-always");
  });
});
