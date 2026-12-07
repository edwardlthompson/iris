import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { botFilesDir } from "./bot-memory.js";
import { listBotWorkspaceAndDocs, readBotFileForViewer } from "./bot-files.js";

describe("bot-files", () => {
  let home: string;
  let prevHome: string | undefined;

  beforeEach(() => {
    prevHome = process.env.IRIS_HOME;
    home = mkdtempSync(join(tmpdir(), "iris-bot-files-"));
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(home, { recursive: true, force: true });
  });

  it("lists workspace files and reads JSON/HTML/MD safely while blocking traversal", async () => {
    const dir = botFilesDir("b1");
    writeFileSync(join(dir, "stats.json"), JSON.stringify({ ok: true }), "utf8");
    writeFileSync(join(dir, "report.html"), "<h1>Hello</h1>", "utf8");

    const list = listBotWorkspaceAndDocs("b1");
    expect(list.map((f) => f.name).sort()).toEqual(["report.html", "stats.json"]);

    const jsonView = await readBotFileForViewer("b1", { kind: "workspace", path: "stats.json" });
    expect(jsonView.ok && jsonView.ext).toBe("json");
    expect(jsonView.ok && jsonView.text).toContain('"ok":true');

    const htmlView = await readBotFileForViewer("b1", { kind: "workspace", path: "report.html" });
    expect(htmlView.ok && htmlView.mime).toBe("text/html");

    const bad = await readBotFileForViewer("b1", { kind: "workspace", path: "../../etc/passwd" });
    expect(bad.ok).toBe(false);
  });
});
