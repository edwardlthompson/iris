import { describe, expect, it } from "vitest";
import { repairToolCallArguments } from "./pool-tool-repair.js";

describe("a path sent under another name", () => {
  it("is read as the path when the call has no path of its own", () => {
    for (const key of ["file_path", "filepath", "filename", "file"]) {
      const args = repairToolCallArguments(
        JSON.stringify({ [key]: "src/a.kt", target: "x", replacement: "y" }),
      );
      expect(args.path).toBe("src/a.kt");
      expect(args.target).toBe("x");
    }
  });

  it("never replaces a path that is there", () => {
    const args = repairToolCallArguments('{"path":"b.txt","file_path":"a.txt"}');
    expect(args.path).toBe("b.txt");
  });

  it("fills in a path that is present but empty", () => {
    const args = repairToolCallArguments('{"path":"  ","file_path":"a.txt"}');
    expect(args.path).toBe("a.txt");
  });

  it("ignores a value that is not text", () => {
    expect(repairToolCallArguments('{"file": 3}').path).toBeUndefined();
    expect(repairToolCallArguments('{"file_path": ""}').path).toBeUndefined();
    expect(repairToolCallArguments('{"file_path": ["a.txt"]}').path).toBeUndefined();
  });

  it("leaves a call with no path of any name as it was", () => {
    expect(repairToolCallArguments('{"target":"x"}')).toEqual({ target: "x" });
  });

  it("still cleans a stray comma off the front of the path, whatever it was called", () => {
    expect(repairToolCallArguments('{"file_path":",src/a.kt"}').path).toBe("src/a.kt");
    expect(repairToolCallArguments('{"path":"},src/a.kt"}').path).toBe("src/a.kt");
  });
});
