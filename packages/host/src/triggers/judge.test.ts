import { describe, expect, it, vi } from "vitest";
import { parseVerdict, veniceJudge } from "./judge.js";

function reply(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}

describe("parseVerdict", () => {
  it("reads yes or no from the first word, and refuses any other answer", () => {
    expect(parseVerdict("Yes")).toBe(true);
    expect(parseVerdict(" no. ")).toBe(false);
    expect(parseVerdict("Yes, because the PR is ready")).toBe(true);
    expect(() => parseVerdict("maybe")).toThrow(/yes or no/);
    expect(() => parseVerdict("")).toThrow(/yes or no/);
  });
});

describe("veniceJudge", () => {
  it("asks a cheap model with the rule and what happened, and returns its yes or no", async () => {
    const fetchImpl = vi.fn(async () => reply("yes"));
    const judge = veniceJudge({
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(judge("only when the PR is ready", "PR o/r#12 changed")).resolves.toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.venice.ai/api/v1/chat/completions");
    const body = JSON.parse(String(init.body)) as { messages: Array<{ content: string }> };
    expect(body.messages[1]?.content).toContain("only when the PR is ready");
    expect(body.messages[1]?.content).toContain("PR o/r#12 changed");
  });

  it("refuses to run without a key, and makes no request", async () => {
    const fetchImpl = vi.fn(async () => reply("yes"));
    const judge = veniceJudge({ apiKey: "", fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(judge("rule", "context")).rejects.toThrow(/key/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("throws when the request fails, so the main turn does not run", async () => {
    const failing = async () => new Response("busy", { status: 503 });
    const judge = veniceJudge({ apiKey: "k", fetchImpl: failing as unknown as typeof fetch });
    await expect(judge("rule", "context")).rejects.toThrow(/503/);
  });
});
