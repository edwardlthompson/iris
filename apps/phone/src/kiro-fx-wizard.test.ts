// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { LEG_WIZARDS } from "../www/tools-ui.js";

function commandsOf(wizard: { commands: [string, string][] }): string[] {
  return wizard.commands.map(([, command]) => command);
}

describe("the setup sheet for Kiro", () => {
  it("takes a Kiro API key under KIRO_API_KEY, the name the host saves", () => {
    expect(LEG_WIZARDS.kiro.envVar).toBe("KIRO_API_KEY");
  });

  it("shows the sign-in command and both of Kiro's install commands", () => {
    const commands = commandsOf(LEG_WIZARDS.kiro);
    expect(commands).toContain("kiro-cli login");
    expect(commands).toContain("irm 'https://cli.kiro.dev/install.ps1' | iex");
    expect(commands).toContain("curl -fsSL https://cli.kiro.dev/install | bash");
  });

  it("links to Kiro's CLI documentation", () => {
    expect(LEG_WIZARDS.kiro.links).toContainEqual(["Kiro CLI docs", "https://kiro.dev/docs/cli/"]);
  });
});

describe("the setup sheet for fx", () => {
  it("signs in with fx login and takes no key of its own", () => {
    expect(LEG_WIZARDS.fx.envVar).toBeUndefined();
    expect(commandsOf(LEG_WIZARDS.fx)).toContain("fx login");
  });

  it("installs from fx.sh on macOS or Linux, and says there is no Windows installer", () => {
    expect(commandsOf(LEG_WIZARDS.fx)).toContain("curl -fsSL https://fx.sh/setup.sh | bash");
    expect(LEG_WIZARDS.fx.desc).toContain("no Windows installer");
  });
});
