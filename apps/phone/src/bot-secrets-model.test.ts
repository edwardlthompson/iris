import { describe, expect, it } from "vitest";
import {
  botSecretDeleteMessage,
  botSecretSaveMessage,
  botSecretsChooserHtml,
  botSecretsListMessage,
  botSecretsSheetHtml,
} from "../www/bot-secrets-model.js";

describe("the phone's per-bot secrets sheet (A-085)", () => {
  it("asks for a bot's saved origins only with a safe bot id", () => {
    expect(botSecretsListMessage("bot-1")).toEqual({ type: "bot_secrets_list", botId: "bot-1" });
    expect(botSecretsListMessage("bot 1")).toBeNull();
  });

  it("saves a secret for an https origin, and adds https when the owner typed only a host", () => {
    expect(
      botSecretSaveMessage("bot-1", "example.com", { username: "me", password: "pw" }),
    ).toEqual({
      type: "bot_secret_save",
      botId: "bot-1",
      origin: "https://example.com",
      fields: { username: "me", password: "pw" },
    });
  });

  it("keeps only the username, password and token fields, and drops the empty ones", () => {
    const msg = botSecretSaveMessage("bot-1", "https://example.com:8443", {
      username: "  ",
      password: "pw",
      token: "",
      other: "x",
    } as Record<string, string>);
    expect(msg?.fields).toEqual({ password: "pw" });
  });

  it("refuses an origin that is not http or https, and a save with no field", () => {
    expect(botSecretSaveMessage("bot-1", "javascript:alert(1)", { password: "pw" })).toBeNull();
    expect(botSecretSaveMessage("bot-1", "https://a b.test", { password: "pw" })).toBeNull();
    expect(
      botSecretSaveMessage("bot-1", "https://example.com", { username: "", password: " " }),
    ).toBeNull();
    expect(botSecretSaveMessage("bad id!", "https://example.com", { password: "pw" })).toBeNull();
  });

  it("refuses a value longer than 500 characters", () => {
    expect(
      botSecretSaveMessage("bot-1", "https://example.com", { token: "t".repeat(501) }),
    ).toBeNull();
  });

  it("deletes the secrets for one origin", () => {
    expect(botSecretDeleteMessage("bot-1", "https://example.com")).toEqual({
      type: "bot_secret_delete",
      botId: "bot-1",
      origin: "https://example.com",
    });
    expect(botSecretDeleteMessage("bot-1", "not an origin")).toBeNull();
  });

  it("lists the bots to choose from, leaving out one with an unsafe id", () => {
    const html = botSecretsChooserHtml([
      { id: "bot-1", name: "Iris <i>one</i>" },
      { id: "../x", name: "skip" },
    ]);
    expect(html).toContain('data-bs-bot="bot-1"');
    expect(html).toContain("Iris &lt;i&gt;one&lt;/i&gt;");
    expect(html).not.toContain("skip");
  });

  it("shows each origin with the names of its saved fields, never a value, and a Delete control per origin", () => {
    const html = botSecretsSheetHtml({
      botId: "bot-1",
      botName: "Iris",
      origins: [
        { origin: "https://example.com", fields: ["username", "password"] },
        { origin: "https://<b>x</b>.test", fields: ["token"] },
      ],
    });
    expect(html).toContain("https://example.com");
    expect(html).toContain("username, password");
    expect(html).toContain('data-bs-del="0"');
    expect(html).toContain('data-bs-del="1"');
    expect(html).toContain("https://&lt;b&gt;x&lt;/b&gt;.test");
    expect(html).not.toContain("<b>x</b>");
  });

  it("gives the password and token fields a masked input, and keeps them out of any value attribute", () => {
    const html = botSecretsSheetHtml({ botId: "bot-1", botName: "Iris", origins: [] });
    expect(html).toContain('type="password"');
    expect(html).not.toMatch(/value="[^"]+"/);
    expect(html).toContain("No secrets saved for this bot yet.");
  });
});
