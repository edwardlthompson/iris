import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runPoolTurn } from "./pool-runtime.js";

type Reply = { content?: string; tool?: { name: string; args: Record<string, unknown> } };
type Body = { messages: Array<{ role: string; content?: unknown }> };

const dirs: string[] = [];
const saved = { home: process.env.IRIS_HOME, host: process.env.OLLAMA_HOST };

afterEach(() => {
  if (saved.home === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = saved.home;
  if (saved.host === undefined) delete process.env.OLLAMA_HOST;
  else process.env.OLLAMA_HOST = saved.host;
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const LEGEND = [
  "**Legend:** state 🔲 open · ✅ done · ❌ blocked",
  "**Row form:** `N. 🔲 [AGENT][LOCAL] Task — scope: path`",
  "> flip its 🔲 → ✅ in the same session",
  "> missing ⇒ the row stays 🔲.",
].join("\n");

function board(rows: string[]): string {
  return `# Build plan\n\n${LEGEND}\n\n### Sprint 84 — Hands-on\n\n${rows.join("\n")}\n`;
}

/** Runs one Ollama turn against a stub that answers with `replies` in order, and returns what it saw. */
async function turn(
  plan: string,
  prompt: string,
  replies: Reply[],
  opts: { turbo?: boolean } = {},
): Promise<{ text: string; notes: string[]; bodies: Body[] }> {
  const home = mkdtempSync(join(tmpdir(), "iris-bpg-home-"));
  const repo = mkdtempSync(join(tmpdir(), "iris-bpg-repo-"));
  dirs.push(home, repo);
  process.env.IRIS_HOME = home;
  writeFileSync(join(repo, "BUILD_PLAN.md"), plan);
  const bodies: Body[] = [];
  let call = 0;
  const srv = createServer((req, res) => {
    res.setHeader("connection", "close");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/api/chat") {
        bodies.push(JSON.parse(raw) as Body);
        const reply = replies[Math.min(call, replies.length - 1)]!;
        call += 1;
        const message = reply.tool
          ? {
              tool_calls: [
                { id: `c${call}`, function: { name: reply.tool.name, arguments: reply.tool.args } },
              ],
            }
          : { content: reply.content ?? "" };
        res.writeHead(200, { "content-type": "application/x-ndjson" });
        res.end(
          `${JSON.stringify({
            model: "qwen3.5:27b",
            message,
            done: true,
            done_reason: reply.tool ? "tool_calls" : "stop",
            prompt_eval_count: 100,
            eval_count: 10,
          })}\n`,
        );
        return;
      }
      if (req.url !== "/v1/chat/completions") {
        res.writeHead(404);
        res.end();
        return;
      }
      bodies.push(JSON.parse(raw) as Body);
      const reply = replies[Math.min(call, replies.length - 1)]!;
      call += 1;
      const message = reply.tool
        ? {
            tool_calls: [
              {
                id: `c${call}`,
                type: "function",
                function: { name: reply.tool.name, arguments: JSON.stringify(reply.tool.args) },
              },
            ],
          }
        : { content: reply.content ?? "" };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "qwen3.5:27b",
          choices: [{ message, finish_reason: reply.tool ? "tool_calls" : "stop" }],
          usage: { prompt_tokens: 100, completion_tokens: 10 },
        }),
      );
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  process.env.OLLAMA_HOST = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const notes: string[] = [];
  try {
    const out = await runPoolTurn(prompt, "ollama:qwen3.5:27b", {
      cwd: repo,
      ...(opts.turbo ? { turbo: true } : {}),
      onEvent: (e) => {
        if (e.kind === "note") notes.push(String(e.text));
      },
    });
    return { text: out.text, notes, bodies };
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
}

const READ_PLAN: Reply = { tool: { name: "read_file", args: { path: "BUILD_PLAN.md" } } };
const ASK = "Finish the remaining open items under Sprint 84.";

describe("BUILD_PLAN guards count rows, not the legend", () => {
  it("accepts a true 0-open claim on a finished board whose legend shows the glyph", async () => {
    const plan = board([
      "1. ✅ [AGENT][LOCAL] Fixtures — scope: `a/`",
      "2. ✅ [AGENT][LOCAL] Docs — scope: `b/`",
    ]);
    const out = await turn(plan, ASK, [READ_PLAN, { content: "Sprint 84 is done: 0 open items." }]);
    expect(out.bodies).toHaveLength(2);
    expect(out.notes.filter((n) => /Rejected hallucinated/.test(n))).toEqual([]);
    expect(out.text).toContain("0 open");
  });

  it("still rejects a 0-open claim while a real row is open, and says how many", async () => {
    const plan = board([
      "1. ✅ [AGENT][LOCAL] Fixtures — scope: `a/`",
      "2. 🔲 [AGENT][LOCAL] Docs — scope: `b/`",
    ]);
    const out = await turn(plan, ASK, [
      READ_PLAN,
      { content: "All done, 0 open items." },
      { content: "Sprint 84 still has one open item: Docs." },
    ]);
    // 1 read + 1 hallucinated reply + 1 rejection + MAX_BUILD_PLAN_STALLS (8) stalled checkoff nudges = 11
    expect(out.bodies).toHaveLength(11);
    expect(out.notes.some((n) => /Rejected hallucinated .* 1 open/.test(n))).toBe(true);
    const rejection = String(out.bodies[2]!.messages.at(-1)!.content);
    expect(rejection).toContain("STILL has 1 open");
  });

  it("does not hold a finished sprint open because another sprint has an open row", async () => {
    const plan = `${board(["1. ✅ [AGENT][LOCAL] Fixtures — scope: `a/`"])}\n### Sprint 85 — Later\n\n1. 🔲 [AGENT][LOCAL] Not started — scope: \`c/\`\n`;
    const out = await turn(plan, ASK, [READ_PLAN, { content: "Sprint 84 has 0 open items." }]);
    expect(out.bodies).toHaveLength(2);
    expect(out.notes.filter((n) => /Rejected hallucinated/.test(n))).toEqual([]);
  });

  it("nudges a Turbo turn that left a real row open, with the real count", async () => {
    const plan = board([
      "1. ✅ [AGENT][LOCAL] Fixtures — scope: `a/`",
      "2. 🔲 [AGENT][LOCAL] Docs — scope: `b/`",
    ]);
    const out = await turn(
      plan,
      ASK,
      [READ_PLAN, { content: "I read the plan." }, { content: "Done." }],
      {
        turbo: true,
      },
    );
    // 1 read + 1 reply + MAX_BUILD_PLAN_STALLS (8) stalled checkoff nudges = 10
    expect(out.bodies).toHaveLength(10);
    expect(out.notes.some((n) => /BUILD_PLAN\.md still has 1 open/.test(n))).toBe(true);
  });

  it("does not nudge a Turbo turn when every row is already done", async () => {
    const plan = board(["1. ✅ [AGENT][LOCAL] Fixtures — scope: `a/`"]);
    const out = await turn(plan, ASK, [READ_PLAN, { content: "Everything was already done." }], {
      turbo: true,
    });
    expect(out.bodies).toHaveLength(2);
    expect(out.notes.filter((n) => /BUILD_PLAN\.md still has/.test(n))).toEqual([]);
  });
});
