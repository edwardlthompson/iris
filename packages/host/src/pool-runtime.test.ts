import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { probePoolStatus, readPoolMasterKey, runPoolTurn } from "./pool-runtime.js";
import { runWithEditOtherRepos } from "./repo-access.js";
import { setLockedRepo } from "./workspace-lock.js";

// The live Venice inventory is a network call. Tests set the balance they want here instead of reaching Venice.
const venice = vi.hoisted(() => ({ live: null as null | Record<string, unknown> }));
vi.mock("./venice-featured.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-featured.js")>()),
  fetchVeniceLiveInventory: async () => venice.live,
}));
afterEach(() => {
  venice.live = null;
});
import {
  buildRepoContext,
  loadPoolSessions,
  persistPoolSessions,
  pickEscalationModel,
} from "./pool-context.js";

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;
// The host keeps its spend by local month (pool-spend-day.ts). Seeding it with the UTC month fails in the last hours
// of a month in zones behind UTC, where the two months differ.
function localMonth(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
const savedKey = process.env.LITELLM_MASTER_KEY;
const savedVeniceKey = process.env.VENICE_API_KEY;

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVeniceKey === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVeniceKey;
  // Windows can hold a file in the temp folder for a moment after a test ends; retry instead of failing the test on EPERM.
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("pool-runtime", () => {
  it("probes local LiteLLM proxy, runs completion, tracks spend, and redacts secrets", async () => {
    const root = mkdtempSync(join(tmpdir(), "iris-pool-rt-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    delete process.env.LITELLM_MASTER_KEY;
    delete process.env.VENICE_API_KEY;

    let failNext = false;
    const srv = createServer((req, res) => {
      // Close each connection after its answer, so a kept-alive socket is never reused as the stub closes it.
      res.setHeader("connection", "close");
      if (req.headers.authorization !== "Bearer sk-iris-testkey99") {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      if (req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "venice/claude-sonnet-4-5" }] }));
        return;
      }
      if (req.url === "/v1/chat/completions") {
        if (failNext) {
          res.writeHead(500, { "content-type": "text/plain" });
          res.end("upstream error with sk-secret-abcdef12345");
          return;
        }
        res.writeHead(200, {
          "content-type": "application/json",
          "x-litellm-response-cost": "0.25",
        });
        res.end(
          JSON.stringify({
            model: "venice/claude-sonnet-4-5",
            choices: [{ message: { content: "pong from pool" } }],
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const port = (srv.address() as { port: number }).port;
    try {
      mkdirSync(root, { recursive: true });
      writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-testkey99\n");
      writeFileSync(
        join(root, "pool.json"),
        JSON.stringify({
          enabled: true,
          proxyUrl: `http://127.0.0.1:${port}`,
          monthlyCapUsd: 0.5,
          defaultModel: "venice/claude-sonnet-4-5",
        }),
      );

      // The probe has a 1.5-second limit, which a loaded run can miss. Retry until it answers; the answer is then cached.
      await vi.waitFor(
        async () => {
          expect((await probePoolStatus({ fresh: true })).connected).toBe(true);
        },
        { timeout: 15_000 },
      );
      const st = await probePoolStatus();
      expect(st.connected).toBe(true);
      expect(st.models).toEqual(["venice/claude-sonnet-4-5"]);

      // The repo context is read from the working folder. This temp folder is not a repo, so a loaded run does not
      // wait on git status of the Iris repo.
      const out = await runPoolTurn("hello", "pool:venice/claude-sonnet-4-5", { cwd: root });
      expect(out.text).toBe("pong from pool");
      expect(out.model).toBe("venice/claude-sonnet-4-5");

      const spend = JSON.parse(readFileSync(join(root, "pool-spend.json"), "utf8")) as {
        spentUsd: number;
      };
      expect(spend.spentUsd).toBe(0.25);

      failNext = true;
      await expect(runPoolTurn("fail", undefined, { cwd: root })).rejects.toThrow(/\*\*\*/);

      // Exceed cap
      await runPoolTurn("second", undefined, { cwd: root }).catch(() => {});
      writeFileSync(
        join(root, "pool-spend.json"),
        JSON.stringify({ month: localMonth(new Date()), spentUsd: 0.5 }),
      );
      await expect(runPoolTurn("blocked", undefined, { cwd: root })).rejects.toThrow(/cap/i);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }, 60_000); // The probe can wait up to 15 seconds on a loaded run, so the test gets a longer budget.

  it("prefers litellm.env over a stale LITELLM_MASTER_KEY environment variable", () => {
    const root = mkdtempSync(join(tmpdir(), "iris-pool-key-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    process.env.LITELLM_MASTER_KEY = "sk-stale-env-key";
    writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-active-file-key\n");
    expect(readPoolMasterKey()).toBe("sk-active-file-key");
  });

  it("persists pool sessions to disk, builds repo context, and escalates to stronger models", async () => {
    const root = mkdtempSync(join(tmpdir(), "iris-pool-ctx-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    const map = new Map([["chat-1", [{ role: "user", content: "hi" }]]]);
    persistPoolSessions(map);
    const loaded = loadPoolSessions();
    expect(loaded.get("chat-1")?.[0]?.content).toBe("hi");

    const ctx = await buildRepoContext();
    expect(ctx).toContain("Locked repo:");
    expect(ctx).toContain("AGENTS.md");

    const next = pickEscalationModel(
      "venice/claude-sonnet-5-5",
      ["venice/claude-sonnet-5-5", "venice/claude-opus-5-5", "venice/claude-fable-5-2"],
      new Set(["venice/claude-sonnet-5-5"]),
    );
    expect(next).toBe("venice/claude-fable-5-2");

    const longMsgs = Array.from({ length: 50 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `Turn ${i}: Puerto Rico population statistic ${3200000 - i * 1000}`,
    }));
    persistPoolSessions(new Map([["bot:pr", longMsgs]]));
    expect(loadPoolSessions().get("bot:pr")).toHaveLength(50);
  }, 60_000); // About 4 s alone on this machine, so it gets the longer budget that the other slow tests have.

  it("nudges Turbo YOLO mode when a model tries to bail out with recommendations and no edits", async () => {
    const root = mkdtempSync(join(tmpdir(), "iris-pool-yolo-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    writeFileSync(join(root, "app.ts"), "export const broken = true;\n");

    let call = 0;
    const srv = createServer(async (req, res) => {
      res.setHeader("connection", "close");
      if (req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "venice/claude-sonnet-5-5" }] }));
        return;
      }
      if (req.url === "/v1/chat/completions") {
        call += 1;
        res.writeHead(200, { "content-type": "application/json" });
        if (call === 1) {
          res.end(
            JSON.stringify({
              model: "venice/claude-sonnet-5-5",
              choices: [
                {
                  message: {
                    tool_calls: [
                      {
                        id: "c1",
                        type: "function",
                        function: {
                          name: "read_file",
                          arguments: JSON.stringify({ path: "app.ts" }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
          return;
        }
        if (call === 2) {
          res.end(
            JSON.stringify({
              model: "venice/claude-sonnet-5-5",
              choices: [
                {
                  message: {
                    content:
                      "## Files changed\nNone.\n## Remaining recommendations\n1. Set broken = false.",
                  },
                },
              ],
            }),
          );
          return;
        }
        if (call === 3) {
          res.end(
            JSON.stringify({
              model: "venice/claude-sonnet-5-5",
              choices: [
                {
                  message: {
                    tool_calls: [
                      {
                        id: "c2",
                        type: "function",
                        function: {
                          name: "edit_file",
                          arguments: JSON.stringify({
                            path: "app.ts",
                            target: "export const broken = true;",
                            replacement: "export const broken = false;",
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
          return;
        }
        res.end(
          JSON.stringify({
            model: "venice/claude-sonnet-5-5",
            choices: [{ message: { content: "Fixed app.ts (`broken = false`)." } }],
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const port = (srv.address() as { port: number }).port;
    try {
      writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-yolo\n");
      writeFileSync(
        join(root, "pool.json"),
        JSON.stringify({
          enabled: true,
          proxyUrl: `http://127.0.0.1:${port}`,
          monthlyCapUsd: 10,
          defaultModel: "venice/claude-sonnet-5-5",
        }),
      );
      await probePoolStatus({ fresh: true });
      const out = await runPoolTurn("Fix broken in app.ts", "pool:venice/claude-sonnet-5-5", {
        cwd: root,
        turbo: true,
      });
      expect(call).toBe(4);
      expect(out.text).toContain("Fixed app.ts");
      expect(readFileSync(join(root, "app.ts"), "utf8")).toContain("broken = false");
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it("edits another local repo only when the bot may edit other repos", async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), "iris-pool-xrepo-")));
    dirs.push(base);
    const irisHome = join(base, ".iris");
    const mainRepo = join(base, "Iris");
    const argusRepo = join(base, "Argus");
    mkdirSync(irisHome, { recursive: true });
    mkdirSync(mainRepo, { recursive: true });
    mkdirSync(argusRepo, { recursive: true });
    execFileSync("git", ["init"], { cwd: mainRepo, windowsHide: true });
    execFileSync("git", ["init"], { cwd: argusRepo, windowsHide: true });
    process.env.IRIS_HOME = irisHome;
    setLockedRepo(mainRepo);
    writeFileSync(join(irisHome, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-xrepo\n");

    // The first reply asks to edit Argus. The second, sent after the tool result, ends the turn.
    const requests: string[] = [];
    const srv = createServer((req, res) => {
      res.setHeader("connection", "close");
      if (req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "venice/claude-sonnet-5-5" }] }));
        return;
      }
      if (req.url === "/v1/chat/completions") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          requests.push(body);
          const message =
            requests.length === 1
              ? {
                  tool_calls: [
                    {
                      id: "x1",
                      type: "function",
                      function: {
                        name: "edit_file",
                        arguments: JSON.stringify({
                          path: "app.ts",
                          repo: "Argus",
                          target: "export const broken = true;",
                          replacement: "export const broken = false;",
                        }),
                      },
                    },
                  ],
                }
              : { content: "Done." };
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ model: "venice/claude-sonnet-5-5", choices: [{ message }] }));
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const port = (srv.address() as { port: number }).port;
    try {
      writeFileSync(
        join(irisHome, "pool.json"),
        JSON.stringify({
          enabled: true,
          proxyUrl: `http://127.0.0.1:${port}`,
          monthlyCapUsd: 10,
          defaultModel: "venice/claude-sonnet-5-5",
        }),
      );
      await probePoolStatus({ fresh: true });

      // Allowed: the edit lands in Argus, and the locked repo is untouched.
      writeFileSync(join(argusRepo, "app.ts"), "export const broken = true;\n");
      requests.length = 0;
      await runWithEditOtherRepos(true, () =>
        runPoolTurn("Fix broken in Argus app.ts", "pool:venice/claude-sonnet-5-5", { turbo: true }),
      );
      expect(readFileSync(join(argusRepo, "app.ts"), "utf8")).toContain("broken = false");
      expect(existsSync(join(mainRepo, "app.ts"))).toBe(false);

      // Not allowed: the same edit is refused, and Argus keeps its text.
      writeFileSync(join(argusRepo, "app.ts"), "export const broken = true;\n");
      requests.length = 0;
      await runWithEditOtherRepos(false, () =>
        runPoolTurn("Fix broken in Argus app.ts", "pool:venice/claude-sonnet-5-5", { turbo: true }),
      );
      expect(readFileSync(join(argusRepo, "app.ts"), "utf8")).toContain("broken = true");
      expect(requests[1]).toContain("Permission denied: editing");
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }, 60_000);

  it("allows Venice turns when local monthlyCapUsd is exceeded because Venice is balance-based", async () => {
    const root = mkdtempSync(join(tmpdir(), "iris-pool-venice-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    const srv = createServer((req, res) => {
      res.setHeader("connection", "close");
      if (req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "venice/claude-sonnet-5-5" }] }));
        return;
      }
      if (req.url === "/v1/chat/completions") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            model: "venice/claude-sonnet-5-5",
            choices: [{ message: { content: "venice ok" } }],
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const port = (srv.address() as { port: number }).port;
    try {
      writeFileSync(
        join(root, "litellm.env"),
        "LITELLM_MASTER_KEY=sk-iris-v\nVENICE_API_KEY=vn_live_test\n",
      );
      writeFileSync(
        join(root, "pool.json"),
        JSON.stringify({
          enabled: true,
          proxyUrl: `http://127.0.0.1:${port}`,
          monthlyCapUsd: 25,
          defaultModel: "venice/claude-sonnet-5-5",
        }),
      );
      writeFileSync(
        join(root, "pool-spend.json"),
        JSON.stringify({ month: localMonth(new Date()), spentUsd: 35.0 }),
      );
      venice.live = {
        models: ["venice/claude-sonnet-5-5"],
        usdBalance: 5,
        diemBalance: 0,
        bundledCredits: null,
        accessPermitted: true,
        nextEpochBegins: null,
      };
      const st = await probePoolStatus({ fresh: true });
      expect(st.connected).toBe(true);
      expect(st.disabledReason).toBeNull();
      const out = await runPoolTurn("hi", "pool:venice/claude-sonnet-5-5", { cwd: root });
      expect(out.text).toBe("venice ok");
      venice.live = null;
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it("rejects a coding turn that hallucinates completion with zero tool calls", async () => {
    const root = mkdtempSync(join(tmpdir(), "iris-pool-notools-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    let hits = 0;
    const srv = createServer((req, res) => {
      req.resume();
      if (req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "venice/test" }] }));
        return;
      }
      if (req.url === "/v1/chat/completions") {
        hits += 1;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            model: "venice/test",
            choices: [
              {
                message: {
                  content: "Sprint 84 complete. Created fixture files and BUILD SUCCESSFUL.",
                },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 12 },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const port = (srv.address() as { port: number }).port;
    try {
      writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-t\n");
      writeFileSync(
        join(root, "pool.json"),
        JSON.stringify({
          enabled: true,
          proxyUrl: `http://127.0.0.1:${port}`,
          monthlyCapUsd: 5,
          defaultModel: "venice/test",
        }),
      );
      await expect(
        runPoolTurn("Complete all of Sprint 84 on the build plan.", "pool:venice/test", {
          cwd: root,
        }),
      ).rejects.toThrow(/without executing any tools/i);
      expect(hits).toBe(2);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});
