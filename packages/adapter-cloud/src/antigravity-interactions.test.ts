import { describe, expect, it } from "vitest";
import { createAntigravityAdapter } from "./antigravity-interactions.js";
import { CloudApiError, CloudValidationError, type CloudRunState } from "./types.js";
import { fakeFetch } from "./fake-fetch.js";

const REPO = "https://github.com/edwardlthompson/iris";

describe("Antigravity interactions adapter (BUILD_PLAN #25)", () => {
  it("starts an interaction with the repository as its source and the key in the header", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "v1_1", status: "in_progress" } }]);
    const adapter = createAntigravityAdapter({ apiKey: "k-123", fetch: f.fetch });
    const handle = await adapter.launch({ prompt: "fix the bug", repoUrl: REPO });

    expect(handle).toEqual({ vendor: "antigravity", id: "v1_1" });
    const call = f.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(call.headers["x-goog-api-key"]).toBe("k-123");
    expect(call.body).toEqual({
      agent: "antigravity-preview-09-2026",
      input: "fix the bug",
      environment: {
        type: "remote",
        sources: [{ type: "repository", source: REPO, target: "/workspace/repo" }],
      },
    });
  });

  it("uses a given agent id, and sends a model only through agent_config", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "v1_2" } }]);
    const adapter = createAntigravityAdapter({ apiKey: "k", fetch: f.fetch, agent: "my-agent" });
    await adapter.launch({ prompt: "p", repoUrl: REPO, model: "gemini-4-carbon" });
    expect(f.calls[0]!.body).toMatchObject({
      agent: "my-agent",
      agent_config: { model: "gemini-4-carbon" },
    });

    const plain = fakeFetch([{ status: 200, body: { id: "v1_3" } }]);
    await createAntigravityAdapter({ apiKey: "k", fetch: plain.fetch }).launch({
      prompt: "p",
      repoUrl: REPO,
    });
    expect(plain.calls[0]!.body).not.toHaveProperty("agent_config");
  });

  it("refuses a ref, a local path, another host, an empty prompt and a foreign handle before any request", async () => {
    const f = fakeFetch([]);
    const adapter = createAntigravityAdapter({ apiKey: "k", fetch: f.fetch });
    await expect(
      adapter.launch({ prompt: "p", repoUrl: REPO, ref: "main" }),
    ).rejects.toBeInstanceOf(CloudValidationError);
    await expect(adapter.launch({ prompt: "p", repoUrl: "/home/me/repo" })).rejects.toBeInstanceOf(
      CloudValidationError,
    );
    await expect(
      adapter.launch({ prompt: "p", repoUrl: "https://gitlab.com/x/y" }),
    ).rejects.toBeInstanceOf(CloudValidationError);
    await expect(adapter.launch({ prompt: "   ", repoUrl: REPO })).rejects.toBeInstanceOf(
      CloudValidationError,
    );
    await expect(adapter.status({ vendor: "cursor", id: "bc_1" })).rejects.toBeInstanceOf(
      CloudValidationError,
    );
    expect(f.calls).toHaveLength(0);
  });

  it("polls the interaction by id and maps each documented status", async () => {
    const cases: Array<[string, CloudRunState]> = [
      ["in_progress", "running"],
      ["requires_action", "idle"],
      ["completed", "finished"],
      ["failed", "failed"],
      ["incomplete", "stopped"],
      ["something_new", "unknown"],
    ];
    for (const [vendorStatus, state] of cases) {
      const f = fakeFetch([
        { status: 200, body: { id: "v1_4", status: vendorStatus, output_text: "done" } },
      ]);
      const adapter = createAntigravityAdapter({ apiKey: "k-9", fetch: f.fetch });
      const out = await adapter.status({ vendor: "antigravity", id: "v1_4" });

      expect(out.state).toBe(state);
      expect(out.summary).toBe("done");
      const call = f.calls[0]!;
      expect(call.method).toBe("GET");
      expect(call.url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions/v1_4");
      expect(call.headers["x-goog-api-key"]).toBe("k-9");
    }
  });

  it("gives no summary when the run has no output text yet", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "v1_5", status: "in_progress" } }]);
    const out = await createAntigravityAdapter({ apiKey: "k", fetch: f.fetch }).status({
      vendor: "antigravity",
      id: "v1_5",
    });
    expect(out).toEqual({ state: "running" });
  });

  it("turns a non-2xx answer into a CloudApiError that carries neither the body nor the key", async () => {
    const f = fakeFetch([{ status: 403, body: { error: "bad key k-123" } }]);
    const adapter = createAntigravityAdapter({ apiKey: "k-123", fetch: f.fetch });
    const err = await adapter.launch({ prompt: "p", repoUrl: REPO }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(CloudApiError);
    expect((err as CloudApiError).status).toBe(403);
    expect((err as CloudApiError).vendor).toBe("antigravity");
    expect(String((err as Error).message)).not.toContain("k-123");
  });

  it("drops a trailing slash from a custom base URL", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "v1_6", status: "completed" } }]);
    await createAntigravityAdapter({
      apiKey: "k",
      fetch: f.fetch,
      baseUrl: "https://example.test/",
    }).status({
      vendor: "antigravity",
      id: "v1_6",
    });
    expect(f.calls[0]!.url).toBe("https://example.test/v1beta/interactions/v1_6");
  });
});
