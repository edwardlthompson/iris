import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeWorkspaceName, openFileToReload, withScrollKept } from "../www/files-live.js";

const changed = [
  { name: "src/a.ts", add: "+2", del: "-1" },
  { name: "docs/b.md", add: "+1", del: "-0" },
];

describe("the open file reloads after an agent turn", () => {
  it("reloads the open file when it is in the changed list and the file view is on screen", () => {
    expect(openFileToReload({ view: "file", openName: "src/a.ts", changed })).toBe("src/a.ts");
  });

  it("leaves a diff on screen alone, even when the file changed", () => {
    expect(openFileToReload({ view: "diff", openName: "src/a.ts", changed })).toBeNull();
  });

  it("does nothing when the open file did not change", () => {
    expect(openFileToReload({ view: "file", openName: "src/other.ts", changed })).toBeNull();
  });

  it("does nothing when no file is open", () => {
    expect(openFileToReload({ view: null, openName: null, changed })).toBeNull();
    expect(openFileToReload({ view: "file", openName: "", changed })).toBeNull();
  });

  it("matches names written with backslashes or a leading ./", () => {
    expect(openFileToReload({ view: "file", openName: ".\\src\\a.ts", changed })).toBe("src/a.ts");
  });
});

describe("normalizeWorkspaceName", () => {
  it("turns backslashes into slashes and drops a leading ./", () => {
    expect(normalizeWorkspaceName("./a\\b.ts")).toBe("a/b.ts");
    expect(normalizeWorkspaceName(undefined)).toBe("");
  });
});

describe("withScrollKept", () => {
  it("puts the reader's scroll position back after the update", () => {
    const el = { scrollTop: 120 };
    const result = withScrollKept(el, () => {
      el.scrollTop = 0;
      return "painted";
    });
    expect(el.scrollTop).toBe(120);
    expect(result).toBe("painted");
  });

  it("runs the update when there is no element", () => {
    expect(withScrollKept(null, () => "painted")).toBe("painted");
  });
});

describe("the page wires the live refresh", () => {
  const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
  const boot = readFileSync(join(www, "boot.js"), "utf8");
  const filesUi = readFileSync(join(www, "files-ui.js"), "utf8");

  it("handles files_refresh by updating the list and reloading an open file that changed", () => {
    expect(boot).toMatch(/msg\.type === "files_refresh"/);
    expect(boot).toContain("openFileToReload({ view, openName: name, changed: files })");
  });

  it("repaints a live reload in place, and only for the file it asked for", () => {
    expect(boot).toContain(
      "refreshingFile && normalizeWorkspaceName(msg.name) === normalizeWorkspaceName(refreshingFile)",
    );
    expect(boot).toContain(
      "normalizeWorkspaceName(workspaceFileView().name) === normalizeWorkspaceName(msg.name)",
    );
    expect(boot).toMatch(/showWorkspaceFile\(msg, \{ keepScroll: true \}\)/);
  });

  it("keeps the scroll position when files-ui repaints", () => {
    expect(filesUi).toMatch(/withScrollKept\(document\.getElementById\("paneDiffBody"\)/);
  });

  it("tells a diff from a file, so a refresh never replaces a diff", () => {
    expect(filesUi).toContain('paneShows = "diff";');
    expect(filesUi).toContain('paneShows = "file";');
  });
});
