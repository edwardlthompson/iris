/** Settings sheet for HEARTBEAT.md, channels.json, SOUL.md/USER.md, and SKILL.md discovery. */
import { closeButtonHtml } from "./close-button.js";
import { esc } from "./rich-markdown.js";
import { openSheet } from "./shell.js";

let activeTab = "heartbeat";

export function showAutonomySheet(state = {}, actions = {}) {
  const ch = state.channels || {};
  const skills = Array.isArray(state.skills) ? state.skills : [];
  const tabs = [
    ["heartbeat", "Heartbeat"],
    ["channels", "Channels"],
    ["profiles", "SOUL / USER"],
    ["skills", `Skills (${skills.length})`],
  ]
    .map(
      ([k, label]) =>
        `<button type="button" class="costLbTab${activeTab === k ? " on" : ""}" data-aut-tab="${k}">${esc(label)}</button>`,
    )
    .join("");

  let body = "";
  if (activeTab === "heartbeat") {
    body =
      `<p class="hint">Periodic background checklist (~/.iris/HEARTBEAT.md). Reply <code>HEARTBEAT_OK</code> stays silent.</p>` +
      `<textarea id="autHeartbeat" rows="8" class="autArea" placeholder="- Check git status">${esc(state.heartbeat || "")}</textarea>` +
      `<div class="uxActionRow"><button type="button" class="botsPrimaryBtn" data-aut-save="HEARTBEAT.md">Save HEARTBEAT.md</button></div>`;
  } else if (activeTab === "channels") {
    body =
      `<p class="hint">Forward Iris notifications &amp; briefings to Discord, Slack, Telegram, or a webhook.</p>` +
      `<label class="autLabel">Discord Webhook URL<input id="autDiscord" value="${esc(ch.discordWebhook || "")}" placeholder="https://discord.com/api/webhooks/..." /></label>` +
      `<label class="autLabel">Slack Webhook URL<input id="autSlack" value="${esc(ch.slackWebhook || "")}" placeholder="https://hooks.slack.com/services/..." /></label>` +
      `<label class="autLabel">Telegram Bot Token<input id="autTgTok" value="${esc(ch.telegram?.botToken || "")}" placeholder="123456:ABC..." /></label>` +
      `<label class="autLabel">Telegram Chat ID<input id="autTgChat" value="${esc(ch.telegram?.chatId || "")}" placeholder="-100..." /></label>` +
      `<label class="autLabel">Generic JSON Webhook<input id="autGeneric" value="${esc(ch.genericWebhook || "")}" placeholder="https://..." /></label>` +
      `<div class="uxActionRow">` +
      `<button type="button" class="botsPrimaryBtn" data-aut-ch-save>Save Channels</button>` +
      `<button type="button" class="opt uxInlineBtn" data-aut-ch-test>Send Test Ping</button>` +
      `</div>`;
  } else if (activeTab === "profiles") {
    body =
      `<label class="autLabel">Agent Persona (SOUL.md)<textarea id="autSoul" rows="5" class="autArea" placeholder="Tone, rules, and persona...">${esc(state.soul || "")}</textarea></label>` +
      `<div class="uxActionRow"><button type="button" class="botsPrimaryBtn" data-aut-save="SOUL.md">Save SOUL.md</button></div>` +
      `<label class="autLabel">User Profile (USER.md)<textarea id="autUser" rows="5" class="autArea" placeholder="Your preferences, stack, and goals...">${esc(state.user || "")}</textarea></label>` +
      `<div class="uxActionRow"><button type="button" class="botsPrimaryBtn" data-aut-save="USER.md">Save USER.md</button></div>`;
  } else {
    body = skills.length
      ? `<div class="autSkills">${skills
          .map(
            (s) =>
              `<div class="autSkillRow"><div><b>${esc(s.name)}</b> <small>[${esc(s.source || "global")}]</small>${s.shadows?.length ? ` <small style="color:#fbbf24">[shadows ${s.shadows.length}]</small>` : ""}</div><div class="hint">${esc(s.description)}</div><div class="autPath">${esc(s.path)}</div></div>`,
          )
          .join("")}</div>`
      : `<p class="hint">No SKILL.md packages found in ~/.iris/skills, .agents/skills, .cursor/skills, or .claude/skills.</p>`;
  }

  openSheet(
    `<div class="sheetTitle"><span>Autonomy &amp; Channels</span>${closeButtonHtml("Close autonomy settings")}</div>` +
      `<div class="costLbTabs">${tabs}</div>` +
      body,
  );

  const root = document.getElementById("sheet");
  if (!root) return;
  root.querySelectorAll("[data-aut-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.autTab || "heartbeat";
      showAutonomySheet(state, actions);
    });
  });
  root.querySelectorAll("[data-aut-save]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const file = btn.dataset.autSave;
      const map = {
        "HEARTBEAT.md": "#autHeartbeat",
        "SOUL.md": "#autSoul",
        "USER.md": "#autUser",
      };
      const content = root.querySelector(map[file])?.value ?? "";
      actions.onSaveFile?.(file, content);
    });
  });
  root.querySelector("[data-aut-ch-save]")?.addEventListener("click", () => {
    const discordWebhook = root.querySelector("#autDiscord")?.value.trim() || undefined;
    const slackWebhook = root.querySelector("#autSlack")?.value.trim() || undefined;
    const genericWebhook = root.querySelector("#autGeneric")?.value.trim() || undefined;
    const botToken = root.querySelector("#autTgTok")?.value.trim() || "";
    const chatId = root.querySelector("#autTgChat")?.value.trim() || "";
    const telegram = botToken && chatId ? { botToken, chatId } : undefined;
    actions.onSaveChannels?.({ discordWebhook, slackWebhook, genericWebhook, telegram });
  });
  root.querySelector("[data-aut-ch-test]")?.addEventListener("click", () => {
    actions.onTestChannels?.();
  });
}
