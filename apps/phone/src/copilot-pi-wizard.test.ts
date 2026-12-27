// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { LEG_WIZARDS } from "../www/tools-ui.js";

function commandsOf(wizard: { commands: [string, string][] }): string[] {
  return wizard.commands.map(([, command]) => command);
}

describe("the setup sheet for GitHub Copilot", () => {
  it("takes a Copilot token under COPILOT_GITHUB_TOKEN, the name the host saves", () => {
    expect(LEG_WIZARDS.copilot.envVar).toBe("COPILOT_GITHUB_TOKEN");
  });

  it("installs the Copilot CLI and signs in with copilot login", () => {
    const commands = commandsOf(LEG_WIZARDS.copilot);
    expect(commands).toContain("npm install -g @github/copilot");
    expect(commands).toContain("copilot login");
  });
});

describe("the setup sheet for Pi", () => {
  it("takes no key of its own, since Pi signs in inside Pi", () => {
    expect(LEG_WIZARDS.pi.envVar).toBeUndefined();
  });

  it("installs Pi and the pinned adapter, then signs in with /login", () => {
    const commands = commandsOf(LEG_WIZARDS.pi);
    expect(commands).toContain("npm install -g --ignore-scripts @earendil-works/pi-coding-agent");
    expect(commands).toContain("npm install -g pi-acp@0.0.36");
    expect(commands).toContain("pi, then /login");
  });
});
