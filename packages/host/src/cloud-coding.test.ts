import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CloudVendor } from "@iris/adapter-cloud";
import type { ApprovalLevel } from "./approval-ladder.js";
import {
  buildCloudCodingAdapter,
  canRunVendor,
  cloudCodingReply,
  codingVendorFor,
  githubRepoUrlOf,
  interruptActiveCloudCoding,
  originOf,
  readCloudCodingConfig,
  runCloudCoding,
  type CloudCodingConfig,
} from "./cloud-coding.js";
import { isCodingCategory } from "./cloud-route.js";

type Reply = { status: number; body: unknown };
type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** Answers each request with the next reply. The last reply repeats, so a run can keep polling. */
function fakeFetch(replies: Reply[]): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fn = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const raw = typeof init?.body === "string" ? init.body : undefined;
    calls.push({
      url,
      method: init?.method ?? "GET",
      headers,
      body: raw === undefined ? undefined : JSON.parse(raw),
    });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)]!;
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch: fn as typeof fetch, calls };
}

const KEY = "sk-test-SECRET-123";
const REPO = "https://github.com/owner/repo";
const CONFIG: CloudCodingConfig = {
  cursorKey: "cur-test-key",
  anthropicKey: KEY,
  claudeAgent: "agent_1",
  claudeEnvironment: "env_1",
  geminiKey: "gem-test-key",
  antigravityAgent: "",
};
const PR = "https://github.com/owner/repo/pull/7";
const CURSOR_LAUNCH: Reply = {
  status: 200,
  body: { id: "bc_1", status: "CREATING", target: { url: "https://cursor.com/agents/bc_1" } },
};
const CLAUDE_LAUNCH: Reply = {
  status: 200,
  body: { id: "sesn_1", type: "session", status: "idle" },
};
const ANTIGRAVITY_LAUNCH: Reply = { status: 200, body: { id: "v1_1", status: "in_progress" } };
const cursorStatus = (status: string, extra: Record<string, unknown> = {}): Reply => ({
  status: 200,
  body: { id: "bc_1", status, ...extra },
});

const roots: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "iris-cloud-coding-"));
  roots.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

type RunOpts = {
  vendor?: CloudVendor;
  replies: Reply[];
  level?: ApprovalLevel;
  approve?: () => Promise<boolean>;
  repoUrl?: string | null;
  remainingUsd?: number | null;
  maxWaitMs?: number;
  sleep?: () => Promise<void>;
};

/** Runs the job against the real adapter with a fake fetch. Polling is instant, and the wait limit is in polls. */
async function runWith(opts: RunOpts) {
  const vendor = opts.vendor ?? "cursor";
  const fake = fakeFetch(opts.replies);
  const adapter = buildCloudCodingAdapter(vendor, CONFIG, fake.fetch);
  const asked: string[] = [];
  const outcome = await runCloudCoding(
    {
      prompt: "Fix the failing test",
      repoUrl: opts.repoUrl === undefined ? REPO : opts.repoUrl,
      vendor,
      approvalLevel: opts.level ?? "turbo",
      remainingUsd: opts.remainingUsd ?? null,
    },
    {
      adapter,
      approve: async (summary: string) => {
        asked.push(summary);
        return opts.approve ? opts.approve() : true;
      },
      sleep: opts.sleep ?? (async () => {}),
      pollMs: 1,
      maxWaitMs: opts.maxWaitMs ?? 2,
    },
  );
  return { outcome, calls: fake.calls, asked };
}

describe("launch through the matching adapter", () => {
  it("cursor: starts a Cloud Agent on the GitHub repo with the prompt and no ref", async () => {
    const { calls } = await runWith({
      vendor: "cursor",
      replies: [CURSOR_LAUNCH, cursorStatus("FINISHED")],
    });
    const launch = calls[0]!;
    expect(launch.method).toBe("POST");
    expect(launch.url).toBe("https://api.cursor.com/v0/agents");
    expect(launch.headers.authorization).toMatch(/^Basic /);
    expect(launch.body).toEqual({
      prompt: { text: "Fix the failing test" },
      source: { repository: REPO },
    });
  });

  it("claude: starts a session with the agent and environment and names the repo in the message", async () => {
    const { calls } = await runWith({
      vendor: "claude",
      replies: [CLAUDE_LAUNCH, { status: 200, body: { id: "sesn_1", status: "running" } }],
    });
    const launch = calls[0]!;
    expect(launch.url).toBe("https://api.anthropic.com/v1/sessions");
    expect(launch.headers["x-api-key"]).toBe(KEY);
    const body = launch.body as {
      agent: string;
      environment_id: string;
      initial_events: { content: { text: string }[] }[];
    };
    expect(body.agent).toBe("agent_1");
    expect(body.environment_id).toBe("env_1");
    const text = body.initial_events[0]!.content[0]!.text;
    expect(text).toContain(REPO);
    expect(text).toContain("Fix the failing test");
  });

  it("antigravity: starts the managed agent with the repo as its source and the prompt as input", async () => {
    const { calls } = await runWith({
      vendor: "antigravity",
      replies: [
        ANTIGRAVITY_LAUNCH,
        { status: 200, body: { id: "v1_1", status: "completed", output_text: "done" } },
      ],
    });
    const launch = calls[0]!;
    expect(launch.url).toContain("/v1beta/interactions");
    const body = launch.body as {
      input: string;
      environment: { sources: { source: string }[] };
    };
    expect(body.input).toBe("Fix the failing test");
    expect(body.environment.sources[0]!.source).toBe(REPO);
  });
});

describe("polling", () => {
  it("keeps polling while the run is running, then reports the finished summary and PR link", async () => {
    let sleeps = 0;
    const { outcome, calls } = await runWith({
      vendor: "cursor",
      maxWaitMs: 5,
      sleep: async () => {
        sleeps += 1;
      },
      replies: [
        CURSOR_LAUNCH,
        cursorStatus("RUNNING"),
        cursorStatus("RUNNING"),
        cursorStatus("FINISHED", { summary: "Fixed the test", target: { prUrl: PR } }),
      ],
    });
    expect(outcome).toEqual({
      kind: "finished",
      vendor: "cursor",
      runId: "bc_1",
      url: "https://cursor.com/agents/bc_1",
      summary: "Fixed the test",
      prUrl: PR,
    });
    expect(calls).toHaveLength(4);
    expect(sleeps).toBe(3);
  });

  it("stops watching at the wait limit and keeps the run link", async () => {
    let sleeps = 0;
    const { outcome, calls } = await runWith({
      vendor: "cursor",
      maxWaitMs: 3,
      sleep: async () => {
        sleeps += 1;
      },
      replies: [CURSOR_LAUNCH, cursorStatus("RUNNING")],
    });
    expect(outcome).toMatchObject({ kind: "timeout", runId: "bc_1" });
    expect(calls).toHaveLength(4);
    expect(sleeps).toBe(3);
  });

  it("antigravity: an idle run (requires_action) is reported as waiting and polling stops", async () => {
    const { outcome, calls } = await runWith({
      vendor: "antigravity",
      maxWaitMs: 5,
      replies: [
        ANTIGRAVITY_LAUNCH,
        { status: 200, body: { id: "v1_1", status: "requires_action" } },
      ],
    });
    expect(outcome).toMatchObject({ kind: "waiting", runId: "v1_1" });
    expect(calls).toHaveLength(2);
  });

  it("claude: an idle session is reported as waiting, not as finished", async () => {
    const { outcome } = await runWith({
      vendor: "claude",
      replies: [CLAUDE_LAUNCH, { status: 200, body: { id: "sesn_1", status: "idle" } }],
    });
    expect(outcome).toMatchObject({ kind: "waiting", runId: "sesn_1" });
  });

  it("a vendor failure ends the wait with the vendor's summary as the reason", async () => {
    const { outcome, calls } = await runWith({
      vendor: "cursor",
      replies: [CURSOR_LAUNCH, cursorStatus("ERROR", { summary: "Tests failed" })],
    });
    expect(outcome).toMatchObject({ kind: "failed", runId: "bc_1", reason: "Tests failed" });
    expect(calls).toHaveLength(2);
  });

  it("a vendor stop is reported as stopped", async () => {
    const { outcome, calls } = await runWith({
      vendor: "claude",
      replies: [CLAUDE_LAUNCH, { status: 200, body: { id: "sesn_1", status: "terminated" } }],
    });
    expect(outcome).toMatchObject({ kind: "stopped", runId: "sesn_1" });
    expect(calls).toHaveLength(2);
  });

  it("a failed status read ends the wait and names the HTTP status", async () => {
    const { outcome, calls } = await runWith({
      vendor: "cursor",
      replies: [CURSOR_LAUNCH, { status: 500, body: {} }],
    });
    expect(outcome).toMatchObject({ kind: "failed" });
    expect((outcome as { reason: string }).reason).toContain("HTTP 500");
    expect(calls).toHaveLength(2);
  });

  it("a refused launch is reported without the key", async () => {
    const { outcome } = await runWith({
      vendor: "claude",
      replies: [{ status: 401, body: { error: `bad key ${KEY}` } }],
    });
    expect(outcome.kind).toBe("launchFailed");
    expect((outcome as { reason: string }).reason).toContain("HTTP 401");
    expect(JSON.stringify(outcome)).not.toContain(KEY);
  });

  it("the Stop button ends the wait at once and the run keeps going at the vendor", async () => {
    let interrupted = false;
    const { outcome, calls } = await runWith({
      vendor: "cursor",
      maxWaitMs: 5,
      sleep: async () => {
        interrupted = interruptActiveCloudCoding();
      },
      replies: [CURSOR_LAUNCH, cursorStatus("RUNNING")],
    });
    expect(interrupted).toBe(true);
    expect(outcome).toMatchObject({ kind: "interrupted", runId: "bc_1" });
    expect(calls).toHaveLength(1);
  });

  it("Stop with no run in progress reports nothing to stop", () => {
    expect(interruptActiveCloudCoding()).toBe(false);
  });
});

describe("result post", () => {
  const finished = {
    kind: "finished" as const,
    vendor: "cursor" as const,
    runId: "bc_1",
    url: "https://cursor.com/agents/bc_1",
    summary: "Fixed the test",
    prUrl: PR,
  };

  it("a finished run posts its label, summary and pull request", () => {
    const reply = cloudCodingReply(finished);
    expect(reply).toContain("Cursor Cloud Agent finished");
    expect(reply).toContain("Fixed the test");
    expect(reply).toContain(`Pull request: ${PR}`);
  });

  it("a finished run without a PR links the run instead", () => {
    const reply = cloudCodingReply({
      kind: "finished",
      vendor: "cursor",
      runId: "bc_1",
      url: "https://cursor.com/agents/bc_1",
      summary: "Fixed the test",
    });
    expect(reply).not.toContain("Pull request");
    expect(reply).toContain("https://cursor.com/agents/bc_1");
  });

  it("a long summary is cut so the chat stays within its limit", () => {
    expect(cloudCodingReply({ ...finished, summary: "x".repeat(9000) }).length).toBeLessThan(4200);
  });

  it("a failed run posts the reason", () => {
    const reply = cloudCodingReply({
      kind: "failed",
      vendor: "cursor",
      runId: "bc_1",
      reason: "Tests failed",
    });
    expect(reply).toContain("did not finish: Tests failed");
  });

  it("an idle run posts the run id and the link, and does not claim it finished", () => {
    const reply = cloudCodingReply({
      kind: "waiting",
      vendor: "antigravity",
      runId: "v1_1",
      url: "https://example.test/run/v1_1",
    });
    expect(reply).toContain("is idle at the vendor (run v1_1)");
    expect(reply).toContain("https://example.test/run/v1_1");
    expect(reply).not.toContain("finished");
  });

  it("a run still going when the host stopped waiting says so", () => {
    expect(cloudCodingReply({ kind: "timeout", vendor: "cursor", runId: "bc_1" })).toContain(
      "still running when the host stopped waiting",
    );
  });

  it("a Stop says the run keeps going at the vendor", () => {
    expect(cloudCodingReply({ kind: "interrupted", vendor: "cursor", runId: "bc_1" })).toMatch(
      /Stopped waiting for Cursor Cloud Agent\. The run keeps going/,
    );
  });

  it("a vendor stop says the vendor stopped the run", () => {
    expect(cloudCodingReply({ kind: "stopped", vendor: "claude", runId: "sesn_1" })).toContain(
      "stopped the run",
    );
  });

  it("a refusal posts its reason as it is", () => {
    const reason = "Cloud coding works on GitHub repos only.";
    expect(cloudCodingReply({ kind: "refused", reason })).toBe(reason);
  });

  it("a declined run says the phone did not allow it", () => {
    expect(cloudCodingReply({ kind: "declined" })).toContain("did not run");
  });

  it("a launch that failed says it did not start", () => {
    expect(
      cloudCodingReply({
        kind: "launchFailed",
        vendor: "claude",
        reason: "claude API returned HTTP 401",
      }),
    ).toContain("did not start");
  });
});

describe("approval", () => {
  it("at Ask the phone is asked, and a denial launches nothing", async () => {
    const { outcome, calls, asked } = await runWith({
      level: "ask",
      approve: async () => false,
      replies: [CURSOR_LAUNCH],
    });
    expect(outcome).toEqual({ kind: "declined" });
    expect(calls).toHaveLength(0);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("owner/repo");
  });

  it("at Ask, an allowed run launches", async () => {
    const { outcome, asked } = await runWith({
      level: "ask",
      approve: async () => true,
      replies: [CURSOR_LAUNCH, cursorStatus("FINISHED")],
    });
    expect(outcome.kind).toBe("finished");
    expect(asked).toHaveLength(1);
  });

  it("at Turbo the run starts without asking", async () => {
    const { outcome, asked } = await runWith({
      level: "turbo",
      replies: [CURSOR_LAUNCH, cursorStatus("FINISHED")],
    });
    expect(outcome.kind).toBe("finished");
    expect(asked).toHaveLength(0);
  });

  it.each(["auto", "ultra"] as const)("at %s the phone is asked before the run", async (level) => {
    const { asked } = await runWith({
      level,
      approve: async () => false,
      replies: [CURSOR_LAUNCH],
    });
    expect(asked).toHaveLength(1);
  });
});

describe("GitHub repos only (#32)", () => {
  it.each([
    ["https://github.com/owner/repo", "https://github.com/owner/repo"],
    ["https://github.com/owner/repo.git", "https://github.com/owner/repo"],
    ["https://github.com/owner/repo/", "https://github.com/owner/repo"],
    ["git@github.com:owner/repo.git", "https://github.com/owner/repo"],
    ["ssh://git@github.com/owner/repo.git", "https://github.com/owner/repo"],
    ["https://gitlab.com/owner/repo.git", null],
    ["https://user:token@github.com/owner/repo.git", null],
    ["https://github.com/owner", null],
    ["C:\\Users\\me\\repo", null],
    ["/home/me/repo", null],
    ["", null],
    [null, null],
    [undefined, null],
  ] as const)("origin %s maps to %s", (origin, expected) => {
    expect(githubRepoUrlOf(origin)).toBe(expected);
  });

  it("a local repo is refused before any request or question", async () => {
    const { outcome, calls, asked } = await runWith({
      repoUrl: null,
      level: "ask",
      replies: [CURSOR_LAUNCH],
    });
    expect(outcome.kind).toBe("refused");
    expect((outcome as { reason: string }).reason).toContain("GitHub repos only");
    expect(calls).toHaveLength(0);
    expect(asked).toHaveLength(0);
  });

  it("a repo with no origin remote is refused end to end, with real git", async () => {
    const dir = tempDir();
    execFileSync("git", ["init", "-q", dir], { stdio: "ignore" });
    const origin = await originOf(dir);
    expect(origin).toBeNull();
    const { outcome, calls } = await runWith({
      repoUrl: githubRepoUrlOf(origin),
      replies: [CURSOR_LAUNCH],
    });
    expect(outcome.kind).toBe("refused");
    expect(calls).toHaveLength(0);
  });

  it("a repo with a GitHub origin is accepted and launched on that repo", async () => {
    const dir = tempDir();
    execFileSync("git", ["init", "-q", dir], { stdio: "ignore" });
    execFileSync(
      "git",
      ["-C", dir, "remote", "add", "origin", "https://github.com/owner/repo.git"],
      {
        stdio: "ignore",
      },
    );
    const origin = await originOf(dir);
    expect(origin).toBe("https://github.com/owner/repo.git");
    const { outcome, calls } = await runWith({
      repoUrl: githubRepoUrlOf(origin),
      replies: [CURSOR_LAUNCH, cursorStatus("FINISHED")],
    });
    expect(outcome.kind).toBe("finished");
    expect((calls[0]!.body as { source: { repository: string } }).source.repository).toBe(REPO);
  });

  it("a GitLab origin is refused", async () => {
    const dir = tempDir();
    execFileSync("git", ["init", "-q", dir], { stdio: "ignore" });
    execFileSync(
      "git",
      ["-C", dir, "remote", "add", "origin", "https://gitlab.com/owner/repo.git"],
      {
        stdio: "ignore",
      },
    );
    const { outcome, calls } = await runWith({
      repoUrl: githubRepoUrlOf(await originOf(dir)),
      replies: [CURSOR_LAUNCH],
    });
    expect(outcome.kind).toBe("refused");
    expect(calls).toHaveLength(0);
  });
});

describe("daily cap", () => {
  it("a spent cap refuses the run before any request", async () => {
    const { outcome, calls } = await runWith({ remainingUsd: 0, replies: [CURSOR_LAUNCH] });
    expect(outcome.kind).toBe("refused");
    expect((outcome as { reason: string }).reason).toContain("cap");
    expect(calls).toHaveLength(0);
  });

  it("money left under the cap lets the run start", async () => {
    const { outcome } = await runWith({
      remainingUsd: 2.5,
      replies: [CURSOR_LAUNCH, cursorStatus("FINISHED")],
    });
    expect(outcome.kind).toBe("finished");
  });
});

describe("keys and routing", () => {
  it("reads the keys from the Iris home file, falls back to the environment, and trims ids", () => {
    const home = tempDir();
    writeFileSync(
      join(home, "cloud-coding.env"),
      ["# cloud coding keys", 'CURSOR_API_KEY="cur-file"', "CLAUDE_AGENT_ID=agent_file", ""].join(
        "\n",
      ),
    );
    const config = readCloudCodingConfig(home, {
      ANTHROPIC_API_KEY: "ant-env",
      CLAUDE_AGENT_ID: "agent_env",
      CLAUDE_ENVIRONMENT_ID: " env_env ",
    });
    expect(config).toEqual({
      cursorKey: "cur-file",
      anthropicKey: "ant-env",
      claudeAgent: "agent_file",
      claudeEnvironment: "env_env",
      geminiKey: "",
      antigravityAgent: "",
    });
  });

  it("a missing home file is not an error", () => {
    expect(readCloudCodingConfig(tempDir(), {}).cursorKey).toBe("");
  });

  it.each([
    ["cursor", { ...CONFIG }, true],
    ["cursor", { ...CONFIG, cursorKey: "" }, false],
    ["claude", { ...CONFIG }, true],
    ["claude", { ...CONFIG, claudeEnvironment: "" }, false],
    ["antigravity", { ...CONFIG }, true],
    ["antigravity", { ...CONFIG, geminiKey: "" }, false],
  ] as const)("%s runnable with this config: %s", (vendor, config, expected) => {
    expect(canRunVendor(vendor, config)).toBe(expected);
  });

  it("an unconfigured vendor cannot be built", () => {
    expect(() => buildCloudCodingAdapter("claude", { ...CONFIG, claudeAgent: "" })).toThrow();
  });

  it.each([
    ["claude-opus-5-5", CONFIG, "claude"],
    ["gemini-3-pro", CONFIG, "antigravity"],
    ["grok-4.7", CONFIG, "cursor"],
    ["claude-opus-5-5", { ...CONFIG, anthropicKey: "" }, "cursor"],
    ["gemini-3-pro", { ...CONFIG, geminiKey: "" }, "cursor"],
    ["grok-4.7", { ...CONFIG, cursorKey: "" }, null],
  ] as const)("model %s with the given keys runs on %s", (model, config, expected) => {
    expect(codingVendorFor(model, config)).toBe(expected);
  });

  it("only the code categories count as coding", () => {
    expect(isCodingCategory("aa_coding_agent")).toBe(true);
    expect(isCodingCategory("aa_terminal_bench")).toBe(true);
    expect(isCodingCategory("design")).toBe(false);
    expect(isCodingCategory(undefined)).toBe(false);
  });
});
