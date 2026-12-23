import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  driveReadFileText,
  driveSearchFiles,
  gmailCreateDraft,
  gmailGetMessageBody,
  refreshGoogleAccessToken,
  withGoogleTokenRefresh,
} from "./connectors/google-oauth.js";
import {
  slackListChannels,
  slackPostMessage,
  slackReadHistory,
  verifySlackEventSignature,
} from "./connectors/slack.js";
import { buildSmtpMimePayload, pollExternalRoutineSources } from "./connectors/smtp-and-pollers.js";
import {
  outlookCreateDraft,
  outlookListEvents,
  outlookListMessages,
  teamsListChats,
  teamsPostChatMessage,
} from "./connectors/microsoft-graph.js";
import {
  asanaListTasks,
  buildAppleMailReadScript,
  jiraSearchIssues,
  trelloListCards,
} from "./connectors/enterprise-tasks.js";
import { parseInboundChannelPayload } from "./inbound-channels.js";
import { drainRoutineEvents } from "./triggers/webhook-server.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Wave 6 connectors & bridges (#134–#136, #154–#156)", () => {
  it("B-010 (#134): refreshes Google OAuth token, retries on 401, reads Gmail body/draft & Drive files", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: "fresh-tok", expires_in: 3600 }))
      .mockResolvedValueOnce(
        json({
          id: "m1",
          payload: {
            headers: [{ name: "Subject", value: "Hi" }],
            body: { data: Buffer.from("Hello Gmail").toString("base64url") },
          },
        }),
      )
      .mockResolvedValueOnce(json({ id: "d1" }))
      .mockResolvedValueOnce(
        json({
          files: [{ id: "f1", name: "Notes", mimeType: "application/vnd.google-apps.document" }],
        }),
      )
      .mockResolvedValueOnce(new Response("Doc body"));

    const tok = await refreshGoogleAccessToken({
      clientId: "cid",
      clientSecret: "csec",
      refreshToken: "rtok",
      fetchFn: f,
    });
    expect(tok.accessToken).toBe("fresh-tok");

    const retried = await withGoogleTokenRefresh(
      "expired",
      async () => "new",
      async (t) => {
        if (t === "expired") throw new Error("HTTP 401");
        return t;
      },
    );
    expect(retried).toBe("new");
    expect((await gmailGetMessageBody("fresh-tok", "m1", f)).body).toBe("Hello Gmail");
    expect(
      (await gmailCreateDraft("fresh-tok", { to: "a@b.com", subject: "S", body: "B" }, f)).id,
    ).toBe("d1");
    const files = await driveSearchFiles("fresh-tok", "Notes", 5, f);
    expect(files[0]?.id).toBe("f1");
    expect(await driveReadFileText("fresh-tok", "f1", files[0]!.mimeType, f)).toBe("Doc body");
  });

  it("B-011 (#135): verifies Slack HMAC and calls channels/history/postMessage", async () => {
    const raw = '{"event":{"text":"hi"}}';
    const sig = `v0=${createHmac("sha256", "sec").update(`v0:1700:${raw}`).digest("hex")}`;
    expect(
      verifySlackEventSignature({
        signingSecret: "sec",
        timestamp: "1700",
        rawBody: raw,
        signature: sig,
      }),
    ).toBe(true);
    expect(
      verifySlackEventSignature({
        signingSecret: "sec",
        timestamp: "1700",
        rawBody: raw,
        signature: "v0=bad",
      }),
    ).toBe(false);

    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ ok: true, channels: [{ id: "C1", name: "general" }] }))
      .mockResolvedValueOnce(json({ ok: true, messages: [{ ts: "1.0", user: "U1", text: "hey" }] }))
      .mockResolvedValueOnce(json({ ok: true, ts: "2.0", channel: "C1" }));
    expect((await slackListChannels("xoxb", f))[0]?.name).toBe("general");
    expect((await slackReadHistory("xoxb", "C1", 5, f))[0]?.text).toBe("hey");
    expect((await slackPostMessage("xoxb", { channel: "C1", text: "ok" }, f)).ts).toBe("2.0");
  });

  it("B-009 / C-005 (#136): builds dot-stuffed SMTP MIME and polls external sources", async () => {
    const mime = buildSmtpMimePayload({
      from: "a@b.com",
      to: "c@d.com",
      subject: "Sub",
      body: "line1\n.dot",
    });
    expect(mime).toContain("..dot");
    drainRoutineEvents();
    const out = await pollExternalRoutineSources({
      email: async () => ["New mail from Alice"],
      slack: async () => ["Slack ping"],
      linear: async () => ["LIN-42 opened"],
    });
    expect(out.pushed).toBe(3);
    expect(drainRoutineEvents()).toHaveLength(3);
  });

  it("B-009 (#154): Microsoft Graph Outlook & Teams wiring", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          value: [
            {
              id: "m1",
              subject: "Plan",
              from: { emailAddress: { address: "a@x.com" } },
              bodyPreview: "p",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(json({ id: "dr1" }))
      .mockResolvedValueOnce(
        json({
          value: [
            {
              id: "e1",
              subject: "Standup",
              start: { dateTime: "2026-12-21" },
              end: { dateTime: "2026-12-21" },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(json({ value: [{ id: "ch1", topic: "Eng" }] }))
      .mockResolvedValueOnce(json({ id: "msg1" }));
    expect((await outlookListMessages("tok", 5, f))[0]?.subject).toBe("Plan");
    expect(
      (await outlookCreateDraft("tok", { to: "b@x.com", subject: "Hi", body: "B" }, f)).id,
    ).toBe("dr1");
    expect((await outlookListEvents("tok", 5, f))[0]?.subject).toBe("Standup");
    expect((await teamsListChats("tok", f))[0]?.topic).toBe("Eng");
    expect((await teamsPostChatMessage("tok", "ch1", "hello", f)).id).toBe("msg1");
  });

  it("B-008 (#155): parses WhatsApp, Signal & iMessage bridge payloads", () => {
    expect(
      parseInboundChannelPayload("whatsapp", {
        entry: [
          { changes: [{ value: { messages: [{ from: "1555123", text: { body: "/status" } }] } }] },
        ],
      }),
    ).toMatchObject({ channel: "whatsapp", senderId: "1555123", command: "status" });

    expect(
      parseInboundChannelPayload("signal", {
        envelope: { sourceNumber: "+1555000", sourceName: "Bob", dataMessage: { message: "yo" } },
      }),
    ).toMatchObject({ channel: "signal", senderId: "+1555000", text: "yo" });

    expect(
      parseInboundChannelPayload("imessage", {
        data: { handle: { address: "bob@icloud.com" }, chatGuid: "iMsg;-;bob", text: "hi" },
      }),
    ).toMatchObject({ channel: "imessage", senderId: "bob@icloud.com", text: "hi" });
  });

  it("B-012 (#156): Jira, Asana, Trello & Apple Mail wiring", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(
        json({ issues: [{ key: "IRIS-1", fields: { summary: "Fix", status: { name: "Open" } } }] }),
      )
      .mockResolvedValueOnce(json({ data: [{ gid: "a1", name: "Task", completed: false }] }))
      .mockResolvedValueOnce(
        json([{ id: "t1", name: "Card", shortUrl: "https://trello.com/c/1" }]),
      );
    expect(
      (
        await jiraSearchIssues(
          { baseUrl: "https://jira.local", email: "u", apiToken: "t", jql: "project=IRIS" },
          f,
        )
      )[0]?.key,
    ).toBe("IRIS-1");
    expect((await asanaListTasks({ token: "t", projectGid: "p1" }, f))[0]?.gid).toBe("a1");
    expect((await trelloListCards({ apiKey: "k", token: "t", boardId: "b1" }, f))[0]?.name).toBe(
      "Card",
    );
    expect(buildAppleMailReadScript(10).command).toBe("osascript");
  });
});
