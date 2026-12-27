import { describe, expect, it } from "vitest";
import {
  confirmLines,
  missingTools,
  progressLabel,
  resultSummary,
} from "../www/cli-install-model.js";
import { commandFor, noInstallerNote } from "../www/cli-setup-model.js";

const catalog = [
  {
    id: "cursor",
    name: "Cursor CLI",
    recommended: true,
    install: {
      windows: "irm 'https://cursor.com/install?win32=true' | iex",
      unix: "curl x | bash",
    },
    installSource: "cursor.com",
  },
  {
    id: "antigravity",
    name: "Antigravity CLI",
    recommended: true,
    install: {
      windows: "irm https://antigravity.google/cli/install.ps1 | iex",
      unix: "curl y | bash",
    },
    installSource: "antigravity.google",
  },
  {
    id: "grok",
    name: "Grok Build",
    recommended: false,
    install: { windows: "irm https://x.ai/cli/install.ps1 | iex", unix: "curl z | bash" },
    installSource: "x.ai",
  },
];

const reply = {
  platform: "win32",
  catalog,
  tools: [
    { id: "cursor", installed: true },
    { id: "antigravity", installed: false },
    { id: "grok", installed: false },
  ],
};

describe("missingTools", () => {
  it("lists only the tools that are not installed, in catalog order", () => {
    expect(missingTools(reply).map((t) => t.id)).toEqual(["antigravity", "grok"]);
  });

  it("is empty before the first check", () => {
    expect(missingTools(null)).toEqual([]);
  });
});

describe("confirmLines", () => {
  it("names each tool with its source and the exact command that will run", () => {
    const lines = confirmLines(reply, ["antigravity"]);
    expect(lines).toEqual([
      "Antigravity CLI, from antigravity.google: irm https://antigravity.google/cli/install.ps1 | iex",
    ]);
  });

  it("uses the unix command when the computer is not Windows", () => {
    const lines = confirmLines({ ...reply, platform: "linux" }, ["antigravity"]);
    expect(lines[0]).toMatch(/curl y \| bash$/);
  });
});

describe("progressLabel", () => {
  it("turns each step state into a short label", () => {
    expect(progressLabel("running")).toBe("Working on it");
    expect(progressLabel("waiting")).toBe("Waiting for you");
    expect(progressLabel("ok")).toBe("Done");
    expect(progressLabel("failed")).toBe("Needs attention");
  });
});

describe("resultSummary", () => {
  it("counts finished steps and says what needs attention", () => {
    expect(
      resultSummary([
        { ok: true, message: "Installed." },
        { ok: false, message: "Sign-in did not finish in time." },
      ]),
    ).toBe("1 of 2 steps finished. 1 needs attention.");
  });

  it("says when everything finished", () => {
    expect(resultSummary([{ ok: true, message: "Done." }])).toBe("1 of 1 steps finished.");
  });
});

describe("a tool with no installer for this computer", () => {
  const fx = {
    id: "fx",
    name: "fx",
    installSource: "fx.sh",
    install: { windows: null, unix: "curl -fsSL https://fx.sh/setup.sh | bash" },
  };

  it("has no command to copy on Windows, and the note says where to get it", () => {
    expect(commandFor(fx, "win32")).toBeNull();
    expect(noInstallerNote(fx, "win32")).toBe(
      "fx has no Windows installer. Install it from fx.sh.",
    );
  });

  it("keeps the command and no note on macOS and Linux", () => {
    expect(commandFor(fx, "darwin")).toBe("curl -fsSL https://fx.sh/setup.sh | bash");
    expect(noInstallerNote(fx, "darwin")).toBeNull();
  });

  it("is left out of Install all on Windows, so nothing impossible is confirmed", () => {
    const reply = { platform: "win32", tools: [{ id: "fx", installed: false }], catalog: [fx] };
    expect(missingTools(reply)).toEqual([]);
    expect(confirmLines(reply, ["fx"])).toEqual([]);
  });

  it("is offered by Install all on macOS, with its command shown", () => {
    const reply = { platform: "darwin", tools: [{ id: "fx", installed: false }], catalog: [fx] };
    expect(missingTools(reply)).toEqual([fx]);
    expect(confirmLines(reply, ["fx"])).toEqual([
      "fx, from fx.sh: curl -fsSL https://fx.sh/setup.sh | bash",
    ]);
  });
});
