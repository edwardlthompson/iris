import { describe, expect, it } from "vitest";
import { installCommandFor } from "./cli-install-runtime.js";
import { CLI_LEG_LABELS } from "./cli-leg-registry.js";
import { fxSpec, kiroSpec, legConfigOptions } from "./cli-leg-specs.js";
import { CLI_CATALOG } from "./cli-setup-catalog.js";
import { isLegKeyEnv, LEG_KEY_ENV_VARS } from "./leg-key-envs.js";
import { LEG_CATALOG } from "./legs.js";

function catalogEntry(id: string) {
  const found = CLI_CATALOG.find((e) => e.id === id);
  if (!found) throw new Error(`no catalog entry for ${id}`);
  return found;
}

describe("Kiro is a command-line leg over Kiro's ACP server", () => {
  it("starts Kiro's V3 ACP server and signs in with Kiro's own CLI login", () => {
    const spec = kiroSpec("/usr/bin/kiro-cli");
    expect(spec.id).toBe("kiro");
    expect(spec.command).toBe("/usr/bin/kiro-cli");
    expect(spec.args).toEqual(["acp", "--agent-engine=v3", "--auth-method=cli"]);
    expect(spec.authMethodId).toBeNull();
  });

  it("turns Kiro's autopilot on only for turbo, so Iris is asked about everything else", () => {
    const spec = kiroSpec("kiro-cli");
    expect(spec.levelConfig?.("turbo")).toEqual([{ configId: "autopilot", value: "on" }]);
    for (const level of ["auto", "ask", "ultra"] as const) {
      expect(spec.levelConfig?.(level)).toEqual([{ configId: "autopilot", value: "off" }]);
    }
  });
});

describe("fx is a command-line leg over fx's ACP server", () => {
  it("starts fx acp and maps each approval level to fx's own session mode", () => {
    const spec = fxSpec("fx");
    expect(spec.id).toBe("fx");
    expect(spec.args).toEqual(["acp"]);
    expect(spec.authMethodId).toBeNull();
    expect(spec.modeFor("turbo")).toBe("full-access");
    expect(spec.modeFor("auto")).toBe("auto");
    expect(spec.modeFor("ask")).toBe("ask");
    expect(spec.modeFor("ultra")).toBe("ask");
  });
});

describe("legConfigOptions adds a level's options to the leg's own options", () => {
  it("returns the leg's own options unchanged when the leg has no level options", () => {
    const base = [{ configId: "model", value: "m1" }];
    expect(legConfigOptions(fxSpec("fx"), "ask", base)).toEqual(base);
  });

  it("appends the level's options after the leg's own options", () => {
    expect(
      legConfigOptions(kiroSpec("kiro-cli"), "ask", [{ configId: "model", value: "m1" }]),
    ).toEqual([
      { configId: "model", value: "m1" },
      { configId: "autopilot", value: "off" },
    ]);
  });
});

describe("the onboarding knows Kiro and fx", () => {
  it("installs Kiro with its official installers and checks sign-in over its ACP server", () => {
    const kiro = catalogEntry("kiro");
    expect(kiro.command).toBe("kiro-cli");
    expect(kiro.install.windows).toContain("cli.kiro.dev/install.ps1");
    expect(kiro.install.unix).toContain("cli.kiro.dev/install");
    expect(kiro.signInArgs).toEqual(["login"]);
    expect(kiro.signInCommand).toBe("kiro-cli login");
    expect(kiro.signInCheck).toEqual({ kind: "acp" });
    expect(kiro.acp).toEqual({
      args: ["acp", "--agent-engine=v3", "--auth-method=cli"],
      authMethod: null,
    });
  });

  it("installs fx on macOS and Linux only, since fx has no Windows installer", () => {
    const fx = catalogEntry("fx");
    expect(fx.command).toBe("fx");
    expect(fx.install.windows).toBeNull();
    expect(fx.install.unix).toBe("curl -fsSL https://fx.sh/setup.sh | bash");
    expect(fx.signInArgs).toEqual(["login"]);
    expect(fx.signInCommand).toBe("fx login");
    expect(fx.signInCheck).toEqual({ kind: "acp" });
    expect(fx.acp).toEqual({ args: ["acp"], authMethod: null });
  });
});

describe("the install step runs only the catalog's fixed commands for this system", () => {
  it("refuses fx on Windows without running anything", () => {
    expect(installCommandFor(catalogEntry("fx"), "win32")).toEqual({
      unavailable: expect.stringContaining("macOS or Linux"),
    });
  });

  it("runs Kiro's PowerShell installer on Windows and its shell installer elsewhere", () => {
    const kiro = catalogEntry("kiro");
    expect(installCommandFor(kiro, "win32")).toEqual({
      file: "powershell.exe",
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", kiro.install.windows],
    });
    expect(installCommandFor(kiro, "linux")).toEqual({
      file: "/bin/sh",
      args: ["-c", kiro.install.unix],
    });
  });
});

describe("a key for Kiro can be saved from the phone, and nothing else", () => {
  it("allows KIRO_API_KEY and keeps the existing provider keys", () => {
    expect(isLegKeyEnv("KIRO_API_KEY")).toBe(true);
    for (const name of ["VENICE_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "XAI_API_KEY"]) {
      expect(isLegKeyEnv(name)).toBe(true);
    }
    expect(LEG_KEY_ENV_VARS.has("KIRO_API_KEY")).toBe(true);
  });

  it("refuses any other environment variable, so the phone cannot set PATH or other host settings", () => {
    expect(isLegKeyEnv("PATH")).toBe(false);
    expect(isLegKeyEnv("NODE_OPTIONS")).toBe(false);
    expect(isLegKeyEnv("")).toBe(false);
  });
});

describe("the registry and the leg catalog show Kiro and fx", () => {
  it("labels both legs and lists them in the leg catalog with their setup", () => {
    expect(CLI_LEG_LABELS.kiro).toBe("Kiro");
    expect(CLI_LEG_LABELS.fx).toBe("fx");
    const kiro = LEG_CATALOG.find((l) => l.id === "kiro");
    const fx = LEG_CATALOG.find((l) => l.id === "fx");
    expect(kiro?.setup).toContain("KIRO_API_KEY");
    expect(fx?.setup).toContain("fx login");
  });
});
