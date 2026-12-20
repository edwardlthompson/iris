import { describe, expect, it } from "vitest";
import { linearCommentIssue, linearCreateIssue, linearListIssues } from "./linear.js";

describe("linear connector", () => {
  it("lists issues with search query", async () => {
    const fakeFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body || "{}"));
      expect(body.variables).toEqual({ first: 5, q: "bug" });
      return new Response(
        JSON.stringify({
          data: {
            searchIssues: {
              nodes: [
                {
                  id: "1",
                  identifier: "ENG-12",
                  title: "Fix bug",
                  url: "https://linear.app/x/ENG-12",
                  state: { name: "In Progress" },
                },
              ],
            },
          },
        }),
        { status: 200 },
      );
    };
    const issues = await linearListIssues({
      apiKey: "lin_api_test",
      query: "bug",
      limit: 5,
      fetch: fakeFetch,
    });
    expect(issues).toEqual([
      {
        id: "1",
        identifier: "ENG-12",
        title: "Fix bug",
        state: "In Progress",
        url: "https://linear.app/x/ENG-12",
      },
    ]);
  });

  it("creates an issue using first team when teamId omitted and adds a comment", async () => {
    let step = 0;
    const fakeFetch: typeof fetch = async () => {
      step += 1;
      if (step === 1) {
        return new Response(JSON.stringify({ data: { teams: { nodes: [{ id: "team-1" }] } } }), {
          status: 200,
        });
      }
      if (step === 2) {
        return new Response(
          JSON.stringify({
            data: {
              issueCreate: {
                success: true,
                issue: {
                  id: "iss-1",
                  identifier: "ENG-99",
                  title: "New task",
                  url: "https://linear.app/x/ENG-99",
                  state: { name: "Todo" },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ data: { commentCreate: { success: true, comment: { id: "c-1" } } } }),
        { status: 200 },
      );
    };
    const created = await linearCreateIssue({
      apiKey: "lin_api_test",
      title: "New task",
      fetch: fakeFetch,
    });
    expect(created.identifier).toBe("ENG-99");
    const comment = await linearCommentIssue({
      apiKey: "lin_api_test",
      issueId: "iss-1",
      body: "On it",
      fetch: fakeFetch,
    });
    expect(comment.id).toBe("c-1");
  });
});
