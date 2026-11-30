import { describe, expect, it } from "vitest";
import {
  checkCliTools,
  createCliStatusReader,
  mergePaths,
  parseLocateOutput,
  parseRegPath,
  type CliProbe,
} from "./cli-setup.js";

const AGY = "C:\\Users\\edwar\\AppData\\Local\\agy\\bin\\agy.exe";
const AGENT_GROK = "C:\\Users\\edwar\\.grok\\bin\\agent.exe";
const GROK = "C:\\Users\\edwar\\.grok\\bin\\grok.exe";

function fakeProbe(opts: {
  found?: Record<string, string[]>;
  versions?: Record<string, string>;
  files?: string[];
  processPath?: string;
  userPath?: string;
}) {
  const seen = { locatePaths: [] as string[], versionFiles: [] as string[] };
  const probe: CliProbe = {
    platform: "win32",
    processPath: opts.processPath ?? "C:\\Windows\\system32",
    userPath: async () => opts.userPath ?? "",
    locate: async (command, pathValue) => {
      seen.locatePaths.push(pathValue);
      return opts.found?.[command] ?? [];
    },
    version: async (file) => {
      seen.versionFiles.push(file);
      return opts.versions?.[file] ?? "";
    },
    exists: (file) => (opts.files ?? []).includes(file),
  };
  return { probe, seen };
}

describe("checkCliTools", () => {
  it("reports an installed tool with the version it prints", async () => {
    const { probe } = fakeProbe({ found: { agy: [AGY] }, versions: { [AGY]: "agy 1.4.4" } });
    const tools = await checkCliTools(probe);
    expect(tools.find((t) => t.id === "antigravity")).toEqual({
      id: "antigravity",
      installed: true,
      path: AGY,
      version: "agy 1.4.4",
      warning: null,
    });
  });

  it("reports a missing tool as not installed", async () => {
    const { probe } = fakeProbe({});
    const tools = await checkCliTools(probe);
    expect(tools.every((t) => t.installed === false)).toBe(true);
  });

  it("warns when the agent command is Grok's program, and does not run that program", async () => {
    const { probe, seen } = fakeProbe({ found: { agent: [AGENT_GROK] }, files: [GROK] });
    const cursor = (await checkCliTools(probe)).find((t) => t.id === "cursor");
    expect(cursor?.installed).toBe(false);
    expect(cursor?.warning).toMatch(/Grok/);
    expect(seen.versionFiles).not.toContain(AGENT_GROK);
  });

  it("treats a version line that names Grok as Grok's program", async () => {
    const { probe } = fakeProbe({
      found: { agent: [AGENT_GROK] },
      versions: { [AGENT_GROK]: "grok 0.9.1" },
    });
    const cursor = (await checkCliTools(probe)).find((t) => t.id === "cursor");
    expect(cursor?.installed).toBe(false);
    expect(cursor?.warning).toMatch(/Grok/);
  });

  it("keeps a tool installed when its version check prints nothing", async () => {
    const { probe } = fakeProbe({ found: { agy: [AGY] } });
    const agy = (await checkCliTools(probe)).find((t) => t.id === "antigravity");
    expect(agy).toMatchObject({ installed: true, version: null });
  });

  it("does not run a version check for a tool without a documented one", async () => {
    const { probe, seen } = fakeProbe({ found: { grok: [GROK] } });
    const grok = (await checkCliTools(probe)).find((t) => t.id === "grok");
    expect(grok?.installed).toBe(true);
    expect(seen.versionFiles).not.toContain(GROK);
  });

  it("searches the person's Windows PATH first, so a changed order is seen without a restart", async () => {
    const { probe, seen } = fakeProbe({ processPath: "C:\\a", userPath: "C:\\b" });
    await checkCliTools(probe);
    expect(seen.locatePaths[0]).toBe("C:\\b;C:\\a");
  });
});

describe("parsers", () => {
  it("reads where.exe output and ignores its INFO line", () => {
    expect(
      parseLocateOutput(`${AGY}\r\nINFO: Could not find files for the given pattern(s).\r\n`),
    ).toEqual([AGY]);
    expect(parseLocateOutput("INFO: Could not find files for the given pattern(s).\r\n")).toEqual(
      [],
    );
  });

  it("reads the user PATH from reg output and expands variables", () => {
    const out =
      "\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\.local\\bin;C:\\Tools\r\n";
    expect(parseRegPath(out, { USERPROFILE: "C:\\Users\\edwar" })).toBe(
      "C:\\Users\\edwar\\.local\\bin;C:\\Tools",
    );
  });

  it("merges PATH lists without repeating entries, ignoring case on Windows", () => {
    expect(mergePaths(";", "C:\\A;C:\\b", "c:\\a;C:\\c")).toBe("C:\\A;C:\\b;C:\\c");
  });
});

describe("createCliStatusReader", () => {
  it("answers from a short cache, then checks again once it expires", async () => {
    const { probe, seen } = fakeProbe({ found: { agy: [AGY] } });
    let now = 1_000;
    const read = createCliStatusReader(probe, { ttlMs: 15_000, now: () => now });
    const first = await read();
    await read();
    expect(seen.locatePaths.length).toBe(4);
    expect(first.type).toBe("cli_status_result");
    expect(first.catalog.length).toBe(4);
    now += 16_000;
    await read();
    expect(seen.locatePaths.length).toBe(8);
  });
});
