import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ClaudeSession, createCliClaudeRuntime, interruptActiveClaude } from "@iris/adapter-claude";
import { resetClaudeTurnForTests, runClaudeTurn, steerClaudeTurn } from "./claude-turn.js";

const fixtures = join(fileURLToPath(new URL(".", import.meta.url)), "..", "test-fixtures");
const oldBin = process.env.CLAUDE_BIN;

afterEach(() => {
  if (oldBin === undefined) delete process.env.CLAUDE_BIN;
  else process.env.CLAUDE_BIN = oldBin;
  resetClaudeTurnForTests();
});

// Prompts here have no spaces on purpose: the Windows .cmd wrapper splits unquoted arguments.
describe("steer against a real child process (fake claude binary)", () => {
  it("stops the running Claude process and resumes the same session with the steer text", async () => {
    process.env.CLAUDE_BIN = join(
      fixtures,
      process.platform === "win32" ? "fake-claude.cmd" : "fake-claude",
    );
    const runOnce = async (prompt: string, resume?: string) => {
      const session = new ClaudeSession({
        runtime: createCliClaudeRuntime(),
        model: "sonnet",
        ...(resume ? { resume } : {}),
      });
      const run = await session.run(prompt);
      return { stopReason: run.stopReason, sessionId: run.sessionId, texts: run.texts };
    };
    const started = Date.now();
    const pending = runClaudeTurn("refactor-everything", runOnce, () => interruptActiveClaude());
    await new Promise((r) => setTimeout(r, 1500));
    expect(steerClaudeTurn("steer-only-fix-parser")).toBe(true);
    const out = await pending;
    expect(out.texts.join("\n")).toContain("resumed with: steer-only-fix-parser");
    // The 30 s original run was cut short, so the whole turn ends well before it would have.
    expect(Date.now() - started).toBeLessThan(20000);
  }, 60000);
});
