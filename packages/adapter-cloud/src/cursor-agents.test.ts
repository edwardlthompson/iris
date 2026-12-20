import { describe, expect, it } from "vitest";
import { createCursorCloudAdapter } from "./cursor-agents.js";
import { CloudApiError, CloudValidationError } from "./types.js";
import { fakeFetch } from "./fake-fetch.js";

const REPO = "https://github.com/edwardlthompson/iris";

describe("Cursor cloud agents adapter", () => {
  it("launches a v0 agent with Basic auth and the repo as source", async () => {
    const f = fakeFetch([
      {
        status: 200,
        body: { id: "bc_1", status: "CREATING", target: { url: "https://cursor.com/agents/bc_1" } },
      },
    ]);
    const adapter = createCursorCloudAdapter({ apiKey: "k-123", fetch: f.fetch });
    const handle = await adapter.launch({ prompt: "fix the bug", repoUrl: REPO, ref: "main" });

    expect(handle).toEqual({ vendor: "cursor", id: "bc_1", url: "https://cursor.com/agents/bc_1" });
    const call = f.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.cursor.com/v0/agents");
    expect(call.headers.authorization).toBe(`Basic ${Buffer.from("k-123:").toString("base64")}`);
    expect(call.body).toEqual({
      prompt: { text: "fix the bug" },
      source: { repository: REPO, ref: "main" },
    });
  });

  it("omits ref and model when they are not given", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "bc_2", status: "CREATING" } }]);
    const adapter = createCursorCloudAdapter({ apiKey: "k", fetch: f.fetch });
    await adapter.launch({ prompt: "p", repoUrl: REPO, model: "gpt-x" });
    expect(f.calls[0]!.body).toEqual({
      prompt: { text: "p" },
      source: { repository: REPO },
      model: "gpt-x",
    });
  });

  it("maps every v0 status to a run state", async () => {
    const cases: Array<[string, string]> = [
      ["CREATING", "running"],
      ["RUNNING", "running"],
      ["FINISHED", "finished"],
      ["ERROR", "failed"],
      ["STOPPED", "stopped"],
      ["EXPIRED", "failed"],
    ];
    for (const [vendorStatus, state] of cases) {
      const f = fakeFetch([
        {
          status: 200,
          body: {
            id: "bc_3",
            status: vendorStatus,
            summary: "done",
            target: { url: "u", prUrl: "pr" },
          },
        },
      ]);
      const adapter = createCursorCloudAdapter({ apiKey: "k", fetch: f.fetch });
      const s = await adapter.status({ vendor: "cursor", id: "bc_3" });
      expect(s.state).toBe(state);
      expect(f.calls[0]!.url).toBe("https://api.cursor.com/v0/agents/bc_3");
      expect(f.calls[0]!.method).toBe("GET");
    }
  });

  it("reports the summary and PR link on a finished run", async () => {
    const f = fakeFetch([
      {
        status: 200,
        body: {
          id: "bc_4",
          status: "FINISHED",
          summary: "Fixed it",
          target: { url: "u", prUrl: "https://github.com/x/y/pull/9" },
        },
      },
    ]);
    const adapter = createCursorCloudAdapter({ apiKey: "k", fetch: f.fetch });
    const s = await adapter.status({ vendor: "cursor", id: "bc_4" });
    expect(s).toEqual({
      state: "finished",
      summary: "Fixed it",
      prUrl: "https://github.com/x/y/pull/9",
    });
  });

  it("maps an unknown vendor status to unknown instead of guessing", async () => {
    const f = fakeFetch([{ status: 200, body: { id: "bc_5", status: "SOMETHING_NEW" } }]);
    const adapter = createCursorCloudAdapter({ apiKey: "k", fetch: f.fetch });
    expect((await adapter.status({ vendor: "cursor", id: "bc_5" })).state).toBe("unknown");
  });

  it("throws CloudApiError with the HTTP status on a failed launch", async () => {
    const f = fakeFetch([{ status: 401, body: { error: "bad key" } }]);
    const adapter = createCursorCloudAdapter({ apiKey: "wrong", fetch: f.fetch });
    await expect(adapter.launch({ prompt: "p", repoUrl: REPO })).rejects.toMatchObject({
      name: "CloudApiError",
      vendor: "cursor",
      status: 401,
    });
    await expect(
      (async () => {
        const g = fakeFetch([{ status: 500, body: {} }]);
        await createCursorCloudAdapter({ apiKey: "k", fetch: g.fetch }).status({
          vendor: "cursor",
          id: "x",
        });
      })(),
    ).rejects.toBeInstanceOf(CloudApiError);
  });

  it("refuses a repo that is not a GitHub repository before any request is sent", async () => {
    const f = fakeFetch([]);
    const adapter = createCursorCloudAdapter({ apiKey: "k", fetch: f.fetch });
    await expect(
      adapter.launch({ prompt: "p", repoUrl: "https://gitlab.com/a/b" }),
    ).rejects.toBeInstanceOf(CloudValidationError);
    await expect(adapter.launch({ prompt: "   ", repoUrl: REPO })).rejects.toBeInstanceOf(
      CloudValidationError,
    );
    expect(f.calls).toHaveLength(0);
  });

  it("refuses a handle from another vendor", async () => {
    const f = fakeFetch([]);
    const adapter = createCursorCloudAdapter({ apiKey: "k", fetch: f.fetch });
    await expect(adapter.status({ vendor: "claude", id: "sesn_1" })).rejects.toBeInstanceOf(
      CloudValidationError,
    );
    expect(f.calls).toHaveLength(0);
  });
});
