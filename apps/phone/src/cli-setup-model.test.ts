import { describe, expect, it } from "vitest";
import {
  checklistProgress,
  cliBlockHtml,
  cliRowHtml,
  commandFor,
  escapeHtml,
  noInstallerNote,
  toolLine,
  toolReady,
} from "../www/cli-setup-model.js";

const WIN_CURSOR = "irm 'https://cursor.com/install?win32=true' | iex";
const UNIX_CURSOR = "curl https://cursor.com/install -fsS | bash";

const cursorEntry = {
  id: "cursor",
  name: "Cursor CLI",
  command: "agent",
  recommended: true,
  install: { windows: WIN_CURSOR, unix: UNIX_CURSOR },
  versionArgs: ["--version"],
  signInCommand: "agent login",
  signInNote: "Then run agent status to check.",
  note: "",
  guide: "cursor.com/docs/cli/installation",
};
const agyEntry = {
  id: "antigravity",
  name: "Antigravity CLI",
  command: "agy",
  recommended: true,
  install: {
    windows: "irm https://antigravity.google/cli/install.ps1 | iex",
    unix: "curl x | bash",
  },
  versionArgs: ["--version"],
  signInCommand: "agy",
  signInNote: "Sign in with Google in the browser.",
  note: "",
  guide: "antigravity.google/docs/getting-started?tab=cli",
};
const grokEntry = {
  id: "grok",
  name: "Grok Build",
  command: "grok",
  recommended: false,
  install: { windows: "irm https://x.ai/cli/install.ps1 | iex", unix: "curl y | bash" },
  versionArgs: null,
  signInCommand: "grok",
  signInNote: "Run it in your project folder.",
  note: "Check access first.",
  guide: "docs.x.ai/build/overview",
};

describe("toolReady", () => {
  it("needs the command installed and the sign-in ticked", () => {
    expect(toolReady({ installed: true }, true)).toBe(true);
    expect(toolReady({ installed: true }, false)).toBe(false);
    expect(toolReady({ installed: false }, true)).toBe(false);
    expect(toolReady(undefined, true)).toBe(false);
  });
});

describe("checklistProgress", () => {
  it("counts only the recommended tools", () => {
    const tools = [
      { id: "cursor", installed: true },
      { id: "antigravity", installed: false },
      { id: "grok", installed: true },
    ];
    expect(checklistProgress(tools, { cursor: true, grok: true })).toEqual({ ready: 1, total: 2 });
  });

  it("counts nothing ready before any check", () => {
    expect(checklistProgress([], {})).toEqual({ ready: 0, total: 2 });
  });
});

describe("toolLine", () => {
  it("shows the warning before anything else", () => {
    expect(toolLine({ installed: false, warning: "Grok's program is in front." })).toBe(
      "Grok's program is in front.",
    );
  });

  it("says when a tool is not installed, and what version it has", () => {
    expect(toolLine({ installed: false, warning: null })).toBe("Not installed yet");
    expect(toolLine({ installed: true, version: "agy 1.4.4", warning: null })).toBe(
      "Installed · agy 1.4.4",
    );
    expect(toolLine({ installed: true, version: null, warning: null })).toBe("Installed");
  });

  it("is a placeholder until the first check arrives", () => {
    expect(toolLine(undefined)).toBe("Checking…");
  });
});

describe("commandFor", () => {
  it("picks the command for the computer's system", () => {
    expect(commandFor(cursorEntry, "win32")).toBe(WIN_CURSOR);
    expect(commandFor(cursorEntry, "linux")).toBe(UNIX_CURSOR);
  });
});

describe("a tool with no installer for the computer's system", () => {
  const fx = {
    id: "fx",
    name: "fx",
    command: "fx",
    recommended: false,
    installSource: "fx.sh",
    versionArgs: null,
    signInArgs: ["login"],
    signInCommand: "fx login",
    signInNote: "Follow its steps.",
    install: { windows: null, unix: "curl -fsSL https://fx.sh/setup.sh | bash" },
  };

  it("shows a note in place of a command to copy on Windows", () => {
    const html = cliRowHtml(fx, undefined, false, "win32");
    expect(html).toContain("fx has no Windows installer. Install it from fx.sh.");
    expect(html).not.toContain("data-cmd=");
    expect(html).not.toContain("null");
  });

  it("keeps the copy button with the command on macOS", () => {
    const html = cliRowHtml(fx, undefined, false, "darwin");
    expect(html).toContain('data-cmd="curl -fsSL https://fx.sh/setup.sh | bash"');
    expect(html).not.toContain("has no Windows installer");
  });

  it("returns no note for a tool that has an installer here", () => {
    expect(noInstallerNote(fx, "darwin")).toBeNull();
    expect(noInstallerNote(cursorEntry, "win32")).toBeNull();
  });
});

describe("escapeHtml", () => {
  it("escapes quotes and angle brackets, so a command stays text", () => {
    expect(escapeHtml(`a 'b' "c" <d> & e`)).toBe("a &#39;b&#39; &quot;c&quot; &lt;d&gt; &amp; e");
  });
});

describe("cliBlockHtml", () => {
  it("shows a placeholder before the first check", () => {
    expect(cliBlockHtml(null, {})).toMatch(/Checking/);
  });

  it("renders each tool with its escaped command, a copy button and a sign-in tick", () => {
    const reply = {
      type: "cli_status_result",
      platform: "win32",
      checkedAt: Date.UTC(2026, 10, 29, 12, 0),
      catalog: [cursorEntry, agyEntry, grokEntry],
      tools: [
        { id: "cursor", installed: false, path: null, version: null, warning: null },
        {
          id: "antigravity",
          installed: true,
          path: "C:\\agy.exe",
          version: "agy 1.4.4",
          warning: null,
        },
        { id: "grok", installed: false, path: null, version: null, warning: null },
      ],
    };
    const html = cliBlockHtml(reply, { antigravity: true });
    expect(html).toContain("1 of 2 recommended tools ready");
    expect(html).toContain("&#39;https://cursor.com/install?win32=true&#39;");
    expect(html).toContain('data-ob="cliCopy"');
    expect(html).toContain('data-cli-signed="antigravity" checked');
    expect(html).toContain("Installed · agy 1.4.4");
    expect(html).toContain("Not installed yet");
  });
});
