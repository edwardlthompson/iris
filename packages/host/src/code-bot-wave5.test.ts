import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listChatMetas, searchChatBodies, setChatMeta } from "./chat-meta.js";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import {
  createDebugSession,
  recordDebugHypothesis,
  recordDebugLog,
  summarizeDebugSession,
} from "./debug-session.js";
import {
  addDiffComment,
  computeWordDiff,
  listDiffComments,
  resolveDiffComment,
} from "./diff-comments.js";
import { scoreCandidateDiffs } from "./multi-model-judge.js";
import { runLifecycleHook } from "./pool-policy.js";
import { structuralReplace, structuralSearch } from "./pool-structural-search.js";
import { checkRolloutHealth } from "./rollout-watch.js";
import { searchAvailableTools } from "./tool-search.js";
import { compareVisualBaseline, saveVisualBaseline } from "./visual-baseline.js";

const tempDirs: string[] = [];
const origHome = process.env.IRIS_HOME;

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  if (origHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = origHome;
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("Code Bot Wave 5 modules", () => {
  it("tracks debug hypotheses and logs (A-007)", () => {
    const s = createDebugSession("500 on /api/pair");
    recordDebugHypothesis(s.id, "Missing header", "confirmed", "seen in log");
    recordDebugLog(s.id, "host", "header undefined");
    const summary = summarizeDebugSession(s.id);
    expect(summary).toContain("CONFIRMED");
    expect(summary).toContain("Logs captured: 1");
  });

  it("performs structural search and preview/apply replace (A-012)", () => {
    const repo = makeTempDir("iris-ast-");
    writeFileSync(join(repo, "demo.ts"), 'console.log("hello");\nconsole.log("bye");\n');
    const hits = structuralSearch(repo, "console.log($MSG)");
    expect(hits).toHaveLength(2);
    expect(hits[0]?.captures.MSG).toBe('"hello"');
    const preview = structuralReplace(repo, "console.log($MSG)", "logger.info($MSG)", false);
    expect(preview.replacements).toBe(2);
    const applied = structuralReplace(repo, "console.log($MSG)", "logger.info($MSG)", true);
    expect(applied.filesChanged).toBe(1);
    expect(structuralSearch(repo, "logger.info($MSG)")).toHaveLength(2);
  });

  it("manages inline diff comments and word-level diffs (A-024)", () => {
    const repo = makeTempDir("iris-dc-");
    addDiffComment(repo, { file: "src/a.ts", line: 10, body: "Handle null" });
    expect(listDiffComments(repo)).toHaveLength(1);
    const id = listDiffComments(repo)[0]!.id;
    resolveDiffComment(repo, id, true);
    expect(listDiffComments(repo)[0]?.resolved).toBe(true);
    const spans = computeWordDiff("const a = 1;", "const a = 2;");
    expect(spans.some((s) => s.kind === "del" && s.text.includes("1"))).toBe(true);
    expect(spans.some((s) => s.kind === "add" && s.text.includes("2"))).toBe(true);
  });

  it("scores parallel best-of-N candidates (A-037) and searches deferred tools (A-054)", () => {
    const ranked = scoreCandidateDiffs([
      { model: "slow", text: "ok", testsPassed: false, diff: "+1\n+2", warnings: 1 },
      {
        model: "clean",
        text: "Minimal verified fix for null check",
        testsPassed: true,
        diff: "+1",
        warnings: 0,
      },
    ]);
    expect(ranked[0]?.model).toBe("clean");
    const tools = searchAvailableTools("sqlite schema");
    expect(tools.some((t) => t.name === "sqlite_inspect")).toBe(true);
  });

  it("compares visual baselines (A-062), chat metadata/body search (A-070), rollout health (A-031), and .cursor/hooks.json fallback (A-048)", async () => {
    const home = makeTempDir("iris-w5-home-");
    const repo = makeTempDir("iris-w5-repo-");
    process.env.IRIS_HOME = home;
    const img1 = join(repo, "a.png");
    const img2 = join(repo, "b.png");
    writeFileSync(img1, "PNGDATA1");
    writeFileSync(img2, "PNGDATA2");
    expect(saveVisualBaseline("home", img1).ok).toBe(true);
    expect(compareVisualBaseline("home", img1).matched).toBe(true);
    expect(compareVisualBaseline("home", img2).matched).toBe(false);

    setChatMeta("c1", { pinned: true, folder: "Core", tags: ["bug"] });
    expect(listChatMetas()[0]?.pinned).toBe(true);
    writeFileSync(
      join(home, "pool-sessions.json"),
      JSON.stringify({ c1: [{ role: "user", content: "investigate websocket reconnect flake" }] }),
    );
    expect(searchChatBodies("reconnect")).toHaveLength(1);

    expect((await checkRolloutHealth("ftp://bad")).ok).toBe(false);

    mkdirSync(join(repo, ".cursor"), { recursive: true });
    writeFileSync(
      join(repo, ".cursor", "hooks.json"),
      JSON.stringify({ hooks: { PreToolUse: [{ command: "echo ok" }] } }),
    );
    const res = await runLifecycleHook("PreToolUse", {}, repo);
    expect(res.blocked).toBe(false);

    const sent: Array<Record<string, unknown>> = [];
    await handleCodeExtraMessage({ type: "tool_search", query: "worktree" }, (p) => sent.push(p), {
      root: repo,
    });
    expect(sent[0]).toMatchObject({ type: "tool_search_result" });
  });
});
