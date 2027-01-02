import { describe, expect, it } from "vitest";
import { createDeltaPoller, jiraAssignedPoller, linearRecentPoller } from "./tracker-poll.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createDeltaPoller", () => {
  it("sets the baseline on the first call and reports only later changes", async () => {
    let items = [{ id: "a", state: "Open" }];
    const poll = createDeltaPoller(
      async () => items,
      (i) => `${i.id}|${i.state}`,
      (i) => `item ${i.id} ${i.state}`,
    );
    expect(await poll()).toEqual([]);
    items = [
      { id: "a", state: "Open" },
      { id: "b", state: "Open" },
    ];
    expect(await poll()).toEqual(["item b Open"]);
    expect(await poll()).toEqual([]);
  });

  it("reports a state change as a new item", async () => {
    let items = [{ id: "a", state: "Open" }];
    const poll = createDeltaPoller(
      async () => items,
      (i) => `${i.id}|${i.state}`,
      (i) => `item ${i.id} ${i.state}`,
    );
    await poll();
    items = [{ id: "a", state: "Done" }];
    expect(await poll()).toEqual(["item a Done"]);
  });

  it("caps one poll at twenty items, so one pass cannot flood a routine", async () => {
    let items: Array<{ id: string }> = [];
    const poll = createDeltaPoller(
      async () => items,
      (i) => i.id,
      (i) => i.id,
    );
    await poll();
    items = Array.from({ length: 30 }, (_, n) => ({ id: `n${n}` }));
    expect(await poll()).toHaveLength(20);
  });

  it("keeps its state through a failed fetch, and reports what it missed afterwards", async () => {
    let fail = false;
    let items = [{ id: "a" }];
    const poll = createDeltaPoller(
      async () => {
        if (fail) throw new Error("network down");
        return items;
      },
      (i) => i.id,
      (i) => i.id,
    );
    await poll();
    fail = true;
    await expect(poll()).rejects.toThrow("network down");
    fail = false;
    items = [{ id: "a" }, { id: "b" }];
    expect(await poll()).toEqual(["b"]);
  });
});

describe("jiraAssignedPoller", () => {
  it("calls the search with basic auth and the default JQL, then reports new issues with their links", async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    let issues = [{ key: "ABC-1", fields: { summary: "First", status: { name: "To Do" } } }];
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({ url: String(url), auth: headers.get("Authorization") });
      return json({ issues });
    }) as typeof fetch;
    const poll = jiraAssignedPoller(
      { baseUrl: "https://example.atlassian.net/", email: "me@example.test", apiToken: "tok" },
      fetchFn,
    );
    expect(await poll()).toEqual([]);
    expect(calls[0]?.url).toContain("https://example.atlassian.net/rest/api/3/search/jql?");
    expect(calls[0]?.url).toContain("assignee+%3D+currentUser%28%29");
    expect(calls[0]?.auth).toBe(`Basic ${Buffer.from("me@example.test:tok").toString("base64")}`);

    issues = [
      { key: "ABC-1", fields: { summary: "First", status: { name: "To Do" } } },
      { key: "ABC-2", fields: { summary: "Second", status: { name: "To Do" } } },
    ];
    expect(await poll()).toEqual([
      "Jira ABC-2 Second (To Do) https://example.atlassian.net/browse/ABC-2",
    ]);
  });

  it("uses the owner's JQL when one is set", async () => {
    let seen = "";
    const fetchFn = (async (url: string | URL | Request) => {
      seen = String(url);
      return json({ issues: [] });
    }) as typeof fetch;
    await jiraAssignedPoller(
      { baseUrl: "https://x.atlassian.net", email: "e", apiToken: "t", jql: "project = OPS" },
      fetchFn,
    )();
    expect(seen).toContain("project+%3D+OPS");
  });
});

describe("linearRecentPoller", () => {
  it("reports new Linear issues, and a state change as a new item", async () => {
    let nodes = [
      {
        id: "1",
        identifier: "ENG-1",
        title: "Old",
        url: "https://linear.app/x/ENG-1",
        state: { name: "Todo" },
      },
    ];
    const fetchFn = (async () => json({ data: { issues: { nodes } } })) as typeof fetch;
    const poll = linearRecentPoller({ apiKey: "lin_api_test" }, fetchFn);
    expect(await poll()).toEqual([]);
    nodes = [
      {
        id: "1",
        identifier: "ENG-1",
        title: "Old",
        url: "https://linear.app/x/ENG-1",
        state: { name: "Done" },
      },
    ];
    expect(await poll()).toEqual(["Linear ENG-1 Old (Done) https://linear.app/x/ENG-1"]);
  });
});
