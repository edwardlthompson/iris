import { describe, expect, it } from "vitest";
import { createClaudeSessionsAdapter, CLAUDE_BETA_HEADER } from "./claude-sessions.js";
import { CloudApiError, CloudValidationError } from "./types.js";
import { fakeFetch } from "./fake-fetch.js";

const REPO = "https://github.com/edwardlthompson/iris";
const OPTS = { apiKey: "sk-test", agentId: "agent_1", environmentId: "env_1" };

describe("Claude managed sessions adapter", () => {
  it("creates a session with the beta header and the prompt as the first message", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "sesn_1", type: "session", status: "idle" } }]);
    const adapter = createClaudeSessionsAdapter({ ...OPTS, fetch: f.fetch });
    const handle = await adapter.launch({ prompt: "add a test", repoUrl: REPO, ref: "dev" });

    expect(handle).toEqual({ vendor: "claude", id: "sesn_1" });
    const call = f.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.anthropic.com/v1/sessions");
    expect(call.headers["anthropic-beta"]).toBe(CLAUDE_BETA_HEADER);
    expect(CLAUDE_BETA_HEADER).toBe("managed-agents-2026-04-01");
    expect(call.headers["x-api-key"]).toBe("sk-test");
    expect(call.headers["anthropic-version"]).toBe("2023-06-01");
    expect(call.body).toMatchObject({
      agent: "agent_1",
      environment_id: "env_1",
      initial_events: [
        {
          type: "user.message",
          content: [{ type: "text", text: expect.stringContaining("add a test") }],
        },
      ],
    });
    const text = (call.body as { initial_events: Array<{ content: Array<{ text: string }> }> })
      .initial_events[0]!.content[0]!.text;
    expect(text).toContain(REPO);
    expect(text).toContain("dev");
  });

  it("maps each session status to a run state", async () => {
    const cases: Array<[string, string]> = [
      ["rescheduling", "running"],
      ["running", "running"],
      ["idle", "idle"],
      ["terminated", "stopped"],
      ["new_thing", "unknown"],
    ];
    for (const [sessionStatus, state] of cases) {
      const f = fakeFetch([
        { status: 200, body: { id: "sesn_2", type: "session", status: sessionStatus } },
      ]);
      const adapter = createClaudeSessionsAdapter({ ...OPTS, fetch: f.fetch });
      expect((await adapter.status({ vendor: "claude", id: "sesn_2" })).state).toBe(state);
      expect(f.calls[0]!.url).toBe("https://api.anthropic.com/v1/sessions/sesn_2");
      expect(f.calls[0]!.method).toBe("GET");
    }
  });

  it("throws CloudApiError on a failed create", async () => {
    const f = fakeFetch([{ status: 429, body: {} }]);
    const adapter = createClaudeSessionsAdapter({ ...OPTS, fetch: f.fetch });
    await expect(adapter.launch({ prompt: "p", repoUrl: REPO })).rejects.toMatchObject({
      name: "CloudApiError",
      vendor: "claude",
      status: 429,
    });
  });

  it("needs an agent and environment before it sends anything", () => {
    const f = fakeFetch([]);
    expect(() => createClaudeSessionsAdapter({ ...OPTS, agentId: "", fetch: f.fetch })).toThrow(
      CloudValidationError,
    );
    expect(() =>
      createClaudeSessionsAdapter({ ...OPTS, environmentId: " ", fetch: f.fetch }),
    ).toThrow(CloudValidationError);
    expect(f.calls).toHaveLength(0);
  });

  it("refuses a handle from another vendor", async () => {
    const f = fakeFetch([]);
    const adapter = createClaudeSessionsAdapter({ ...OPTS, fetch: f.fetch });
    await expect(adapter.status({ vendor: "cursor", id: "bc_1" })).rejects.toBeInstanceOf(
      CloudValidationError,
    );
    expect(f.calls).toHaveLength(0);
  });

  it("is a CloudApiError type so callers can branch on it", () => {
    expect(new CloudApiError("claude", 500)).toBeInstanceOf(Error);
  });
});
