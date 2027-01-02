import { describe, expect, it } from "vitest";
import { slackChannelPoller } from "./tracker-poll.js";
import { slackListMessages } from "./slack.js";

const TOKEN = "xoxb-test-token-1234567890";
const CHANNEL = "C0123456";

/** A fetch stand-in whose reply can change between calls. It records each URL and its headers. */
function fakeSlack(initial: { body: unknown; status?: number }) {
  const state = { body: initial.body, status: initial.status ?? 200 };
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fn = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response(JSON.stringify(state.body), {
      status: state.status,
      headers: { "content-type": "application/json" },
    });
  };
  return { state, calls, fetchFn: fn as unknown as typeof fetch };
}

describe("Slack channel reader (FU-03)", () => {
  it("reads the newest messages, with the token only in the Authorization header", async () => {
    const slack = fakeSlack({
      body: {
        ok: true,
        messages: [
          { ts: "1700000000.000100", user: "U111", text: "deploy is green" },
          { ts: "1700000001.000200", text: "no user field" },
          { nope: true },
        ],
      },
    });
    const out = await slackListMessages({ token: TOKEN, channel: CHANNEL }, slack.fetchFn);
    expect(out).toEqual([
      { ts: "1700000000.000100", user: "U111", text: "deploy is green" },
      { ts: "1700000001.000200", user: "someone", text: "no user field" },
    ]);
    expect(slack.calls[0]?.url).toContain("conversations.history?channel=C0123456&limit=20");
    expect(slack.calls[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(slack.calls[0]?.url).not.toContain(TOKEN);
  });

  it("throws Slack's reason code, and never the token", async () => {
    const slack = fakeSlack({ body: { ok: false, error: "channel_not_found" } });
    const err = await slackListMessages({ token: TOKEN, channel: CHANNEL }, slack.fetchFn).catch(
      (e: unknown) => e,
    );
    expect(String(err)).toContain("channel_not_found");
    expect(String(err)).not.toContain(TOKEN);
  });

  it("throws on an HTTP error, such as a rate limit", async () => {
    const slack = fakeSlack({ body: {}, status: 429 });
    await expect(
      slackListMessages({ token: TOKEN, channel: CHANNEL }, slack.fetchFn),
    ).rejects.toThrow(/HTTP 429/);
  });

  it("caps the message count and the length of each text", async () => {
    const messages = Array.from({ length: 30 }, (_, i) => ({
      ts: `1.${i}`,
      user: "U1",
      text: "x".repeat(600),
    }));
    const slack = fakeSlack({ body: { ok: true, messages } });
    const out = await slackListMessages({ token: TOKEN, channel: CHANNEL }, slack.fetchFn);
    expect(out).toHaveLength(20);
    expect(out[0]?.text).toHaveLength(500);
  });

  it("reports each message once, and only the ones that are new after the first poll", async () => {
    const slack = fakeSlack({
      body: { ok: true, messages: [{ ts: "1.1", user: "U1", text: "old" }] },
    });
    const poll = slackChannelPoller({ token: TOKEN, channel: CHANNEL }, slack.fetchFn);
    expect(await poll()).toEqual([]);
    slack.state.body = {
      ok: true,
      messages: [
        { ts: "2.2", user: "U2", text: "new one" },
        { ts: "1.1", user: "U1", text: "old" },
      ],
    };
    expect(await poll()).toEqual([`Slack ${CHANNEL} from U2: new one`]);
    expect(await poll()).toEqual([]);
  });
});
