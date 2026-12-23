import { describe, expect, it, vi } from "vitest";
import {
  CLOUD_PLUGIN_CATALOG,
  createClaudeSessionsAdapter,
  createCodexCloudAdapter,
  createDevinCloudAdapter,
  createGitHubCopilotCloudAdapter,
  createJulesCloudAdapter,
  createOpenHandsCloudAdapter,
} from "./index.js";

function jsonResp(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("cloud plugin agents (#118) and Claude readEvents (A-043)", () => {
  it("lists all 5 optional plug-in cloud agents in catalog", () => {
    expect(CLOUD_PLUGIN_CATALOG.map((e) => e.id)).toEqual([
      "copilot",
      "codex",
      "devin",
      "jules",
      "openhands",
    ]);
  });

  it("GitHub Copilot cloud agent launches issue assigned to copilot-swe-agent and polls state", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResp({ number: 42, html_url: "https://github.com/acme/app/issues/42" }),
      )
      .mockResolvedValueOnce(
        jsonResp({
          state: "closed",
          body: "Done",
          pull_request: { html_url: "https://github.com/acme/app/pull/43" },
        }),
      );
    const ad = createGitHubCopilotCloudAdapter({ token: "gh-test", fetch: fetchMock });
    const h = await ad.launch({ prompt: "Fix bug", repoUrl: "https://github.com/acme/app" });
    expect(h.id).toBe("acme/app#42");
    const st = await ad.status(h);
    expect(st).toEqual({
      state: "finished",
      summary: "Done",
      prUrl: "https://github.com/acme/app/pull/43",
    });
  });

  it("Codex, Devin, Jules, and OpenHands adapters launch and poll cleanly", async () => {
    const codexFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResp({ id: "cx-1", url: "https://example.com/cx-1" }))
      .mockResolvedValueOnce(
        jsonResp({ status: "completed", summary: "ok", pr_url: "https://github.com/a/b/pull/1" }),
      );
    const codex = createCodexCloudAdapter({ apiKey: "k", fetch: codexFetch });
    const cxH = await codex.launch({ prompt: "Add test", repoUrl: "https://github.com/a/b" });
    expect((await codex.status(cxH)).state).toBe("finished");

    const devinFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResp({ session_id: "dv-1", url: "https://app.devin.ai/dv-1" }))
      .mockResolvedValueOnce(jsonResp({ status_enum: "working" }));
    const devin = createDevinCloudAdapter({ apiKey: "k", fetch: devinFetch });
    const dvH = await devin.launch({ prompt: "Refactor", repoUrl: "https://github.com/a/b" });
    expect((await devin.status(dvH)).state).toBe("running");

    const julesFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResp({ name: "sessions/jl-9" }))
      .mockResolvedValueOnce(
        jsonResp({
          state: "COMPLETED",
          outputs: [{ pullRequest: { url: "https://github.com/a/b/pull/9" } }],
        }),
      );
    const jules = createJulesCloudAdapter({ apiKey: "k", fetch: julesFetch });
    const jlH = await jules.launch({ prompt: "Polish", repoUrl: "https://github.com/a/b" });
    expect(jlH.id).toBe("jl-9");
    expect((await jules.status(jlH)).prUrl).toBe("https://github.com/a/b/pull/9");

    const ohFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResp({ conversation_id: "oh-5" }))
      .mockResolvedValueOnce(jsonResp({ status: "FINISHED", last_agent_message: "All green" }));
    const oh = createOpenHandsCloudAdapter({
      apiKey: "k",
      baseUrl: "https://oh.local",
      fetch: ohFetch,
    });
    const ohH = await oh.launch({ prompt: "Ship", repoUrl: "https://github.com/a/b" });
    expect((await oh.status(ohH)).summary).toBe("All green");
  });

  it("Claude Managed Agents readEvents extracts session text events", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResp({
        data: [
          { type: "agent.message", content: [{ type: "text", text: "Tests passed." }] },
          { type: "agent.note", content: [] },
        ],
      }),
    );
    const claude = createClaudeSessionsAdapter({
      apiKey: "k",
      agentId: "ag-1",
      environmentId: "env-1",
      fetch: fetchMock,
    });
    const events = await claude.readEvents?.({ vendor: "claude", id: "sess-1" });
    expect(events).toEqual(["Tests passed."]);
  });
});
