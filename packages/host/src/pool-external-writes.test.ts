import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { resolveCatalogRepo } from "./cross-repo.js";
import { runPoolTurn } from "./pool-runtime.js";

// Another local repo the bot reaches. It is "external": not the Iris repo the turn runs in.
vi.mock("./cross-repo.js", async (orig) => ({
  ...(await orig<typeof import("./cross-repo.js")>()),
  resolveCatalogRepo: vi.fn(),
}));

// No live Venice key: the test runs against the stub proxy, not the owner's Venice balance.
vi.mock("./venice-key.js", async (orig) => ({
  ...(await orig<typeof import("./venice-key.js")>()),
  readVeniceKey: () => "",
}));

/** A stub LiteLLM proxy: the first completion asks for `script`, the next one says "done". */
let server: Server;
let port = 0;
let script: { name: string; args: Record<string, string> } = { name: "write_file", args: {} };
let toolResults: string[] = [];

function answer(req: IncomingMessage, res: ServerResponse): void {
  if (req.url === "/v1/models") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "venice/x" }] }));
    return;
  }
  if (req.url !== "/v1/chat/completions") {
    res.writeHead(404);
    res.end();
    return;
  }
  let raw = "";
  req.on("data", (chunk: Buffer) => {
    raw += chunk.toString("utf8");
  });
  req.on("end", () => {
    const body = JSON.parse(raw) as { messages: Array<{ role: string; content?: string }> };
    const results = body.messages.filter((m) => m.role === "tool");
    for (const r of results) toolResults.push(String(r.content ?? ""));
    const message = results.length
      ? { role: "assistant", content: "done" }
      : {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: script.name, arguments: JSON.stringify(script.args) },
            },
          ],
        };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        model: "venice/x",
        choices: [{ message, finish_reason: results.length ? "stop" : "tool_calls" }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      }),
    );
  });
}

beforeAll(async () => {
  server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  port = (server.address() as { port: number }).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

let root = "";
let otherRoot = "";
let savedHome: string | undefined;
let savedKey: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-ext-writes-"));
  otherRoot = mkdtempSync(join(tmpdir(), "iris-ext-repo-"));
  mkdirSync(join(otherRoot, "docs"), { recursive: true });
  writeFileSync(join(otherRoot, "docs", "NEWS_INBOX.md"), "# News Inbox\n");
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  process.env.IRIS_HOME = root;
  delete process.env.LITELLM_MASTER_KEY;
  writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-ext-writes-test\n");
  writeFileSync(
    join(root, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
  toolResults = [];
  vi.mocked(resolveCatalogRepo).mockResolvedValue({
    root: otherRoot,
    name: "other",
    external: true,
  });
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  rmSync(root, { recursive: true, force: true });
  rmSync(otherRoot, { recursive: true, force: true });
});

const appendInbox = {
  name: "write_file",
  args: {
    path: "docs/NEWS_INBOX.md",
    repo: "other",
    mode: "append",
    content: "\n## 2026-12-09\n\n- An item\n",
  },
};

describe("writes to another repo are refused at every level", () => {
  it("at Turbo, an append to another repo is refused, and the file is untouched", async () => {
    script = appendInbox;
    const onApproval = vi.fn(async () => true);
    await runPoolTurn("do the thing", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
      onApproval,
    });
    expect(onApproval).not.toHaveBeenCalled();
    expect(toolResults[0]).toMatch(
      /^Permission denied: writing "docs\/NEWS_INBOX.md" in repo "other"/,
    );
    expect(readFileSync(join(otherRoot, "docs", "NEWS_INBOX.md"), "utf8")).toBe("# News Inbox\n");
  });

  it("at Auto, an external write is refused without asking the phone", async () => {
    script = appendInbox;
    const onApproval = vi.fn(async () => true);
    await runPoolTurn("do the thing", "pool:venice/x", {
      cwd: root,
      turbo: false,
      approval: "auto",
      onApproval,
    });
    expect(onApproval).not.toHaveBeenCalled();
    expect(toolResults[0]).toMatch(/^Permission denied/);
    expect(readFileSync(join(otherRoot, "docs", "NEWS_INBOX.md"), "utf8")).toBe("# News Inbox\n");
  });

  it("a delete in another repo is refused, and the file stays", async () => {
    script = { name: "delete_file", args: { path: "docs/NEWS_INBOX.md", repo: "other" } };
    const onApproval = vi.fn(async () => true);
    await runPoolTurn("do the thing", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
      onApproval,
    });
    expect(onApproval).not.toHaveBeenCalled();
    expect(toolResults[0]).toMatch(/^Permission denied: deleting/);
    expect(readFileSync(join(otherRoot, "docs", "NEWS_INBOX.md"), "utf8")).toBe("# News Inbox\n");
  });

  it("a write to the locked repo still lands when no other repo is named", async () => {
    script = { name: "write_file", args: { path: "notes.md", content: "# Notes\n" } };
    await runPoolTurn("do the thing", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
      onApproval: async () => false,
    });
    expect(toolResults[0]).not.toMatch(/^Permission denied/);
    expect(readFileSync(join(root, "notes.md"), "utf8")).toBe("# Notes\n");
  });
});
