import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { astRewriteTool, rewriteCallees } from "./pool-ast-rewrite.js";

describe("AST-aware callee rewrite (A-006)", () => {
  it("renames calls to the callee and leaves strings, comments and other names alone", () => {
    const src =
      'console.log("console.log is noisy"); // console.log here\nconst x = 1;\nlogger.log(x);\n';
    const r = rewriteCallees(src, "a.ts", "console.log", "logger.info");
    expect(r.count).toBe(1);
    expect(r.text).toBe(
      'logger.info("console.log is noisy"); // console.log here\nconst x = 1;\nlogger.log(x);\n',
    );
  });

  it("rewrites nested calls of the same callee", () => {
    const r = rewriteCallees(
      "console.log(console.log(1));\n",
      "a.ts",
      "console.log",
      "logger.info",
    );
    expect(r.count).toBe(2);
    expect(r.text).toBe("logger.info(logger.info(1));\n");
  });

  it("works on JavaScript and TSX files", () => {
    expect(rewriteCallees("console.log(1);\n", "a.js", "console.log", "logger.info").count).toBe(1);
    expect(
      rewriteCallees(
        "const v = <div>{console.log(1)}</div>;\n",
        "a.tsx",
        "console.log",
        "logger.info",
      ).count,
    ).toBe(1);
  });

  it("finds nothing when the callee is never called", () => {
    expect(rewriteCallees("const x = 1;\n", "a.ts", "console.log", "logger.info").count).toBe(0);
  });

  describe("the tool", () => {
    let dir = "";

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "iris-astrw-"));
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it("previews without writing, and writes only when apply is true", async () => {
      const file = join(dir, "log.ts");
      writeFileSync(file, 'console.log("hi");\n');
      const preview = await astRewriteTool(
        { path: "log.ts", callee: "console.log", replacement: "logger.info" },
        dir,
      );
      expect(preview).toContain("Preview: 1 call(s)");
      expect(readFileSync(file, "utf8")).toBe('console.log("hi");\n');

      const applied = await astRewriteTool(
        { path: "log.ts", callee: "console.log", replacement: "logger.info", apply: true },
        dir,
      );
      expect(applied).toContain("Rewrote 1 call(s)");
      expect(readFileSync(file, "utf8")).toBe('logger.info("hi");\n');
    });

    it("refuses a replacement that is not a plain name path", async () => {
      writeFileSync(join(dir, "log.ts"), 'console.log("hi");\n');
      expect(
        await astRewriteTool(
          { path: "log.ts", callee: "console.log", replacement: "x(); evil()" },
          dir,
        ),
      ).toBe("Rejected: replacement must be a plain name such as logger.info.");
    });

    it("refuses files it cannot rewrite, and paths outside the locked repo", async () => {
      writeFileSync(join(dir, "notes.md"), "console.log\n");
      expect(
        await astRewriteTool(
          { path: "notes.md", callee: "console.log", replacement: "logger.info" },
          dir,
        ),
      ).toContain("AST rewrite works on TypeScript and JavaScript files");
      expect(
        await astRewriteTool(
          { path: "../x.ts", callee: "console.log", replacement: "logger.info" },
          dir,
        ),
      ).toBe("Rejected: path must stay inside the locked repo.");
    });

    it("says when the callee is not called in the file", async () => {
      writeFileSync(join(dir, "a.ts"), "const x = 1;\n");
      expect(
        await astRewriteTool(
          { path: "a.ts", callee: "console.log", replacement: "logger.info" },
          dir,
        ),
      ).toBe("No call to console.log in a.ts.");
    });

    it("refuses a callee the file declares, so no call is left pointing at an undefined name", async () => {
      const file = join(dir, "salute.ts");
      const src = "function salute(name: string) {\n  return name;\n}\nsalute('Ada');\n";
      writeFileSync(file, src);
      const preview = await astRewriteTool(
        { path: "salute.ts", callee: "salute", replacement: "greet" },
        dir,
      );
      expect(preview).toContain("Rejected:");
      expect(preview).toContain("declared or imported in this file");
      const applied = await astRewriteTool(
        { path: "salute.ts", callee: "salute", replacement: "greet", apply: true },
        dir,
      );
      expect(applied).toContain("declared or imported in this file");
      expect(readFileSync(file, "utf8")).toBe(src);
    });

    it("refuses a callee the file imports, because the import would keep the old name", async () => {
      const file = join(dir, "use.ts");
      const src = "import { salute } from './greet';\nsalute('Ada');\n";
      writeFileSync(file, src);
      const applied = await astRewriteTool(
        { path: "use.ts", callee: "salute", replacement: "greet", apply: true },
        dir,
      );
      expect(applied).toContain("declared or imported in this file");
      expect(readFileSync(file, "utf8")).toBe(src);
    });

    it("still renames a global callee when only a method shares its name", async () => {
      const file = join(dir, "method.ts");
      writeFileSync(file, "class Greeter {\n  salute() {\n    return 1;\n  }\n}\nsalute();\n");
      const applied = await astRewriteTool(
        { path: "method.ts", callee: "salute", replacement: "greet", apply: true },
        dir,
      );
      expect(applied).toContain("Rewrote 1 call(s) to greet");
      expect(readFileSync(file, "utf8")).toBe(
        "class Greeter {\n  salute() {\n    return 1;\n  }\n}\ngreet();\n",
      );
    });
  });
});
