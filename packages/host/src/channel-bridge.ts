import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { decryptAtRest, encryptAtRest } from "./at-rest-crypto.js";
import { jsonObject, readStateFile } from "./state-file.js";

export interface ChannelBridgeConfig {
  discordWebhook?: string;
  slackWebhook?: string;
  genericWebhook?: string;
  telegram?: { botToken: string; chatId: string };
}

function configPath(irisHome?: string): string {
  const dir = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  return join(dir, "channels.json");
}

export function readChannelConfig(filePath = configPath()): ChannelBridgeConfig {
  // Rule R-02: saveChannelConfig writes the whole config back, so an unreadable config is kept aside, never read as empty.
  return readStateFile(filePath, {} as ChannelBridgeConfig, (text) =>
    jsonObject<ChannelBridgeConfig>(decryptAtRest(text.trim())),
  );
}

export function saveChannelConfig(cfg: ChannelBridgeConfig, filePath = configPath()): void {
  mkdirSync(join(filePath, ".."), { recursive: true });
  writeFileSync(filePath, encryptAtRest(JSON.stringify(cfg, null, 2)), {
    encoding: "utf8",
    mode: 0o600,
  });
}

export interface ChannelDispatchResult {
  attempted: number;
  sent: number;
  failed: number;
  details: Array<{ channel: string; ok: boolean; status?: number; error?: string }>;
}

/** Forward Iris notifications/summaries to configured Discord, Slack, Telegram, or webhook endpoints (B-008). */
export async function dispatchChannelAlertDetailed(
  title: string,
  body: string,
  cfg?: ChannelBridgeConfig,
  fetchFn: typeof fetch = fetch,
): Promise<ChannelDispatchResult> {
  if (!cfg && process.env.VITEST) return { attempted: 0, sent: 0, failed: 0, details: [] };
  const target = cfg || readChannelConfig();
  const text = `**${title}**\n${body}`.slice(0, 1900);
  const details: ChannelDispatchResult["details"] = [];
  const postJson = async (channel: string, url: string, payload: unknown) => {
    try {
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        details.push({ channel, ok: false, status: res.status, error: `HTTP ${res.status}` });
      } else {
        details.push({ channel, ok: true, status: res.status });
      }
    } catch (err) {
      details.push({
        channel,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const tasks: Array<Promise<void>> = [];
  if (target.discordWebhook)
    tasks.push(postJson("discord", target.discordWebhook, { content: text }));
  if (target.slackWebhook)
    tasks.push(postJson("slack", target.slackWebhook, { text: `${title}\n${body}` }));
  if (target.genericWebhook)
    tasks.push(postJson("webhook", target.genericWebhook, { title, body, at: Date.now() }));
  if (target.telegram?.botToken && target.telegram?.chatId) {
    const url = `https://api.telegram.org/bot${target.telegram.botToken}/sendMessage`;
    tasks.push(
      postJson("telegram", url, { chat_id: target.telegram.chatId, text: `${title}\n${body}` }),
    );
  }
  await Promise.all(tasks);
  const sent = details.filter((d) => d.ok).length;
  return { attempted: details.length, sent, failed: details.length - sent, details };
}

/** Back-compatible wrapper returning count of successfully delivered channel alerts. */
export async function dispatchChannelAlert(
  title: string,
  body: string,
  cfg?: ChannelBridgeConfig,
  fetchFn: typeof fetch = fetch,
): Promise<number> {
  const res = await dispatchChannelAlertDetailed(title, body, cfg, fetchFn);
  return res.sent;
}
