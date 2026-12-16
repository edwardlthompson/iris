import { describe, expect, it } from "vitest";
import { buildDiagnosticsMessage, validateDiagnostics } from "../www/code-intel-model.js";

describe("file diagnostics query (A-018, Check file in the code-intelligence sheet)", () => {
  it("keeps the trimmed path of the file to check", () => {
    expect(validateDiagnostics({ path: " src/app.ts " })).toEqual({
      ok: true,
      query: { action: "diagnostics", path: "src/app.ts" },
    });
  });

  it("asks for a file path when it is blank", () => {
    expect(validateDiagnostics({ path: "   " })).toEqual({
      ok: false,
      error: "Enter a file path inside the repo.",
    });
  });

  it("builds one lsp_query for the file, with no line or column", () => {
    const { query } = validateDiagnostics({ path: "src/app.ts" });
    expect(buildDiagnosticsMessage(query)).toEqual({
      type: "lsp_query",
      action: "diagnostics",
      path: "src/app.ts",
    });
  });
});
