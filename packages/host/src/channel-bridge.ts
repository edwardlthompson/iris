import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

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
  if (!existsSync(filePath)) return {};
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as ChannelBridgeConfig;
  } catch {
    return {};
  }
}

export function saveChannelConfig(cfg: ChannelBridgeConfig, filePath = configPath()): void {
  mkdirSync(join(filePath, ".."), { recursive: true });
  writeFileSync(filePath, JSON.stringify(cfg, null, 2), "utf8");
}

/** Forward Iris notifications/summaries to configured Discord, Slack, Telegram, or webhook endpoints. */
export async function dispatchChannelAlert(
  title: string,
  body: string,
  cfg?: ChannelBridgeConfig,
  fetchFn: typeof fetch = fetch,
): Promise<number> {
  if (!cfg && process.env.VITEST) return 0;
  const target = cfg || readChannelConfig();
  const text = `**${title}**\n${body}`.slice(0, 1900);
  const tasks: Array<Promise<unknown>> = [];
  const postJson = (url: string, payload: unknown) =>
    fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => undefined);

  if (target.discordWebhook) tasks.push(postJson(target.discordWebhook, { content: text }));
  if (target.slackWebhook) tasks.push(postJson(target.slackWebhook, { text: `${title}\n${body}` }));
  if (target.genericWebhook)
    tasks.push(postJson(target.genericWebhook, { title, body, at: Date.now() }));
  if (target.telegram?.botToken && target.telegram?.chatId) {
    const url = `https://api.telegram.org/bot${target.telegram.botToken}/sendMessage`;
    tasks.push(postJson(url, { chat_id: target.telegram.chatId, text: `${title}\n${body}` }));
  }
  await Promise.all(tasks);
  return tasks.length;
}
