import { describe, expect, it } from "vitest";
import { installCommandFor } from "./cli-install-runtime.js";
import { CLI_LEG_LABELS } from "./cli-leg-registry.js";
import { copilotSpec, piSpec } from "./cli-leg-specs.js";
import { CLI_CATALOG } from "./cli-setup-catalog.js";
import { isLegKeyEnv } from "./leg-key-envs.js";
import { LEG_CATALOG } from "./legs.js";

function catalogEntry(id: string) {
  const found = CLI_CATALOG.find((e) => e.id === id);
  if (!found) throw new Error(`no catalog entry for ${id}`);
  return found;
}

describe("GitHub Copilot is a command-line leg over Copilot's ACP server", () => {
  it("starts copilot --acp and sets no mode, so Iris decides each request", () => {
    const spec = copilotSpec("copilot");
    expect(spec.id).toBe("copilot");
    expect(spec.args).toEqual(["--acp"]);
    expect(spec.authMethodId).toBeNull();
    expect(spec.modeFor("turbo")).toBeNull();
    expect(spec.modeFor("ask")).toBeNull();
  });

  it("does not hand Copilot the host's GitHub token, since Copilot would use it instead of its own login", () => {
    expect(copilotSpec("copilot").githubAuthEnv).toBe(false);
  });
});

describe("Pi is a command-line leg over the pi-acp adapter", () => {
  it("starts the adapter with no extra flags and sets no mode", () => {
    const spec = piSpec("pi-acp");
    expect(spec.id).toBe("pi");
    expect(spec.command).toBe("pi-acp");
    expect(spec.args).toEqual([]);
    expect(spec.modeFor("turbo")).toBeNull();
  });
});

describe("the onboarding knows Copilot and Pi", () => {
  it("installs the Copilot CLI from npm on every system and signs in with copilot login", () => {
    const copilot = catalogEntry("copilot");
    expect(copilot.command).toBe("copilot");
    expect(copilot.install.windows).toBe("npm install -g @github/copilot");
    expect(copilot.install.unix).toBe("npm install -g @github/copilot");
    expect(copilot.signInArgs).toEqual(["login"]);
    expect(copilot.signInCommand).toBe("copilot login");
    expect(copilot.acp).toEqual({ args: ["--acp"], authMethod: null });
  });

  it("installs Pi and the pinned pi-acp adapter, and signs in with /login inside Pi", () => {
    const pi = catalogEntry("pi");
    expect(pi.command).toBe("pi-acp");
    expect(pi.install.windows).toBe(
      "npm install -g --ignore-scripts @earendil-works/pi-coding-agent; npm install -g pi-acp@0.0.36",
    );
    expect(pi.install.unix).toBe(
      "npm install -g --ignore-scripts @earendil-works/pi-coding-agent && npm install -g pi-acp@0.0.36",
    );
    expect(pi.signInCommand).toBe("pi");
    expect(pi.signInNote).toContain("/login");
    expect(pi.acp).toEqual({ args: [], authMethod: null });
  });

  it("runs Pi's two installs as one shell command on macOS and Linux", () => {
    const pi = catalogEntry("pi");
    expect(installCommandFor(pi, "linux")).toEqual({
      file: "/bin/sh",
      args: ["-c", pi.install.unix],
    });
  });

  it("labels both legs and lists them in the leg catalog with their setup", () => {
    expect(CLI_LEG_LABELS.copilot).toBe("GitHub Copilot");
    expect(CLI_LEG_LABELS.pi).toBe("Pi");
    expect(LEG_CATALOG.find((l) => l.id === "copilot")?.setup).toContain("copilot login");
    expect(LEG_CATALOG.find((l) => l.id === "pi")?.setup).toContain("/login");
  });

  it("lets the phone save Copilot's token, and no other new name", () => {
    expect(isLegKeyEnv("COPILOT_GITHUB_TOKEN")).toBe(true);
    expect(isLegKeyEnv("GH_TOKEN")).toBe(false);
  });
});
