import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// BUILD_PLAN #32: cloud coding runs in the vendor's sandbox, never on this PC. The adapters only make HTTPS calls
// through an injected fetch, so no adapter source may import a module that reaches a local shell, filesystem or socket.
const here = dirname(fileURLToPath(import.meta.url));
const FORBIDDEN_IMPORT =
  /from\s+["'](?:node:)?(?:child_process|fs|fs\/promises|os|net|tls|dgram|worker_threads|cluster)["']/;
const SHELL_CALL = /\b(?:exec|execSync|execFile|spawn|spawnSync|fork)\s*\(/;

const sources = readdirSync(here).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("cloud coding adapters have no local shell or filesystem (BUILD_PLAN #32)", () => {
  it("finds the adapter sources it checks", () => {
    expect(sources).toEqual(
      expect.arrayContaining([
        "types.ts",
        "cursor-agents.ts",
        "claude-sessions.ts",
        "antigravity-interactions.ts",
        "index.ts",
      ]),
    );
  });

  it.each(sources)(
    "%s imports no shell, filesystem or socket module, and runs no command",
    (file) => {
      const text = readFileSync(join(here, file), "utf8");
      expect(text).not.toMatch(FORBIDDEN_IMPORT);
      expect(text).not.toMatch(SHELL_CALL);
    },
  );
});
