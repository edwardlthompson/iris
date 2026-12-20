import { describe, expect, it } from "vitest";
import { notionAppendPage, notionReadPage, notionSearch } from "./notion.js";

describe("notion connector", () => {
  it("searches pages and extracts titles", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          results: [
            {
              id: "pg-1",
              object: "page",
              url: "https://notion.so/pg-1",
              properties: { Name: { type: "title", title: [{ plain_text: "Roadmap" }] } },
            },
          ],
        }),
        { status: 200 },
      );
    const hits = await notionSearch({ token: "ntn_test", query: "Roadmap", fetch: fakeFetch });
    expect(hits).toEqual([
      { id: "pg-1", object: "page", title: "Roadmap", url: "https://notion.so/pg-1" },
    ]);
  });

  it("reads blocks and appends text to a page", async () => {
    const fakeFetch: typeof fetch = async (_url, init) => {
      if (init?.method === "GET") {
        return new Response(
          JSON.stringify({
            results: [
              { type: "heading_1", heading_1: { rich_text: [{ plain_text: "Notes" }] } },
              { type: "paragraph", paragraph: { rich_text: [{ plain_text: "First line" }] } },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ results: [{ id: "blk-1" }] }), { status: 200 });
    };
    const text = await notionReadPage({ token: "ntn_test", pageId: "pg-1", fetch: fakeFetch });
    expect(text).toBe("Notes\nFirst line");
    const appended = await notionAppendPage({
      token: "ntn_test",
      pageId: "pg-1",
      text: "Hello",
      fetch: fakeFetch,
    });
    expect(appended.blockCount).toBe(1);
  });
});
