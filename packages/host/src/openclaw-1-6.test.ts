import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readAgentProfiles } from "./agent-profile.js";
import { dispatchChannelAlert } from "./channel-bridge.js";
import { buildHeartbeatPrompt, isHeartbeatOk, readHeartbeatChecklist } from "./heartbeat.js";
import { requestNodeAction, settleNodeAction } from "./node-actions.js";
import { runBrowserAction } from "./pool-browser.js";
import { discoverSkills, loadSkillContent } from "./skill-loader.js";

describe("openclaw parity 1-6", () => {
  it("parses HEARTBEAT.md items and detects HEARTBEAT_OK", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-hb-"));
    expect(readHeartbeatChecklist(dir)).toEqual([]);
    fs.writeFileSync(path.join(dir, "HEARTBEAT.md"), "# comment\n- Check CI status\n", "utf8");
    const prompt = buildHeartbeatPrompt(dir);
    expect(prompt).toContain("Check CI status");
    expect(isHeartbeatOk("HEARTBEAT_OK")).toBe(true);
    expect(isHeartbeatOk("CI failed on main")).toBe(false);
  });

  it("discovers and loads SKILL.md packages and SOUL.md/USER.md profiles", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "iris-home-"));
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "iris-repo-"));
    const skillDir = path.join(repo, ".agents", "skills", "deploy-check");
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, "SKILL.md"),
      "---\nname: deploy-check\ndescription: Verify release artifacts\n---\nRun pnpm lint.\n",
      "utf8",
    );
    fs.writeFileSync(path.join(home, "USER.md"), "Prefer concise TypeScript.\n", "utf8");

    const skills = discoverSkills(repo, home);
    expect(skills[0]?.name).toBe("deploy-check");
    expect(loadSkillContent("deploy-check", repo, home)).toContain("Run pnpm lint.");
    expect(readAgentProfiles({ repoRoot: repo, irisHome: home })).toContain(
      "Prefer concise TypeScript.",
    );
  });

  it("dispatches alerts to Discord/Slack/Telegram/webhook channels", async () => {
    const calls: string[] = [];
    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    const sent = await dispatchChannelAlert(
      "Iris · Bot",
      "Done",
      {
        discordWebhook: "https://discord.example/hook",
        slackWebhook: "https://slack.example/hook",
        telegram: { botToken: "tok", chatId: "123" },
      },
      mockFetch,
    );
    expect(sent).toBe(3);
    expect(calls).toHaveLength(3);
  });

  it("resolves bidirectional node actions and validates browser actions", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const pending = requestNodeAction({ action: "clipboard_read" }, (m) => {
      sent.push(m);
      settleNodeAction(String(m.id), { ok: true, data: "copied text" });
    });
    const res = await pending;
    expect(res.ok).toBe(true);
    expect(res.data).toBe("copied text");

    const badNav = await runBrowserAction({ action: "navigate", url: "file:///etc/passwd" });
    expect(badNav).toMatch(/Rejected|unavailable/);
  });

  it("lets an agent focus the desktop window and read the active window without a screenshot", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const focusP = requestNodeAction({ action: "focus_window" }, (m) => {
      sent.push(m);
      settleNodeAction(String(m.id), { ok: true, data: "Focused" });
    });
    const focusRes = await focusP;
    expect(sent[0]?.action).toBe("focus_window");
    expect(focusRes.ok).toBe(true);
    expect(focusRes.data).toBe("Focused");

    const activeP = requestNodeAction({ action: "active_window" }, (m) => {
      settleNodeAction(String(m.id), { ok: true, data: "Iris — app.phone" });
    });
    const activeRes = await activeP;
    expect(activeRes.data).toBe("Iris — app.phone");
  });

  it("lets an agent target the Android node and drive its UI by selector", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const capP = requestNodeAction({ action: "node_capabilities", target: "android" }, (m) => {
      sent.push(m);
      settleNodeAction(String(m.id), {
        ok: true,
        data: JSON.stringify({ platform: "android", operable: true, actions: ["ui_click"] }),
      });
    });
    const cap = await capP;
    expect(sent[0]?.target).toBe("android");
    expect(JSON.parse(String(cap.data)).platform).toBe("android");

    const clickP = requestNodeAction(
      { action: "ui_click", selector: "#send", target: "desktop" },
      (m) => {
        sent.push(m);
        settleNodeAction(String(m.id), { ok: true, data: "Clicked #send" });
      },
    );
    const click = await clickP;
    expect(sent[1]?.selector).toBe("#send");
    expect(click.ok).toBe(true);
    expect(click.data).toBe("Clicked #send");
  });
});
