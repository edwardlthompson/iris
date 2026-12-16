import { execFile, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
import {
  deleteBotMemoryLine,
  deleteProfileFact,
  listBotMemoryLines,
  readProfileFacts,
  setProfileFact,
  updateBotMemoryLine,
} from "./bot-memory.js";
import {
  listBotWorkspaceAndDocs,
  openBotFileInDefaultApp,
  readBotFileForViewer,
} from "./bot-files.js";
import { listBotSkills, readBotSkill, saveBotSkill, deleteBotSkill } from "./bot-skills.js";
import {
  appendGroupMessage,
  listBotGroups,
  readGroupMessages,
  saveBotGroup,
  setPrimaryBot,
  suggestRoutineFromHistory,
} from "./bot-groups.js";
import { listBotPages, patchBotPage, readBotPage, writeBotPage } from "./bot-pages.js";
import { botSpendThisMonth, pickCrossFamilyReviewer, runModelBakeoff } from "./bot-multimodel.js";
import { listBots } from "./bots-schedules.js";
import {
  cancelSignInHandoff,
  completeSignInHandoff,
  listPendingHandoffs,
} from "./browser/handoff.js";
import {
  deleteBotSecret,
  listBotSecretOrigins,
  saveBotSecret,
  type SecretFields,
} from "./browser/secrets.js";
import {
  buildOAuthAuthorizeUrl,
  buildPkceChallenge,
  CONNECTOR_TEMPLATES,
  exchangeOAuthCode,
  loadConnectorCredentials,
  type ConnectorTemplate,
} from "./mcp-http.js";
import { probePoolStatus, runPoolTurn } from "./pool-runtime.js";

export type ExtraBotMsg =
  | { type: "bot_secret_save"; botId: string; origin: string; fields: SecretFields }
  | { type: "bot_secrets_list"; botId: string }
  | { type: "bot_secret_delete"; botId: string; origin: string }
  | { type: "handoff_list"; botId?: string }
  | { type: "handoff_complete"; id: string }
  | { type: "handoff_cancel"; id: string }
  | { type: "bot_bakeoff"; prompt: string; models: string[] }
  | { type: "bot_spend_get"; botId: string }
  | { type: "bot_cross_review"; authorModel: string; text: string }
  | { type: "bot_memory_list"; botId: string }
  | { type: "bot_memory_update"; botId: string; index: number; text: string }
  | { type: "bot_memory_delete"; botId: string; index: number }
  | { type: "profile_facts_get" }
  | { type: "profile_fact_set"; key: string; value: string }
  | { type: "profile_fact_delete"; key: string }
  | { type: "skills_list" }
  | { type: "skill_read"; slug: string }
  | {
      type: "skill_save";
      slug: string;
      content: string;
      name?: string;
      description?: string;
      instructions?: string;
    }
  | { type: "skill_delete"; slug: string; name?: string }
  | { type: "bot_set_primary"; botId: string }
  | { type: "bot_routine_suggest"; botId: string; recentPrompts: string[] }
  | { type: "bot_groups_list" }
  | { type: "bot_group_save"; name: string; botIds: string[]; id?: string }
  | { type: "bot_group_messages"; groupId: string }
  | { type: "bot_group_send"; groupId: string; text: string }
  | { type: "bot_pages_list" }
  | { type: "bot_page_read"; slug: string }
  | { type: "bot_page_write"; slug: string; content: string }
  | { type: "bot_page_patch"; slug: string; target: string; replacement: string }
  | { type: "connectors_list" }
  | {
      type: "connector_auth_url";
      id: ConnectorTemplate["id"];
      clientId: string;
      redirectUri: string;
      state?: string;
    }
  | {
      type: "connector_auth_exchange";
      id: ConnectorTemplate["id"];
      code: string;
      codeVerifier: string;
      clientId: string;
      redirectUri: string;
      clientSecret?: string;
    }
  | { type: "document_save_desktop"; filename: string; base64: string }
  | { type: "bot_files_list"; id: string }
  | { type: "bot_file_get"; id: string; kind?: string; path?: string; docId?: string }
  | {
      type: "bot_file_open";
      id: string;
      kind?: string;
      path?: string;
      docId?: string;
      resolveOnly?: boolean;
    };

/** Handles Phases 2, 3b, 4c, 5, 6, and 7 WS routes. Returns true when handled. */
export async function handleBotExtraMessage(
  raw: { type: string } & Record<string, unknown>,
  reply: (msg: Record<string, unknown>) => void,
  broadcastAll: (msg: Record<string, unknown>) => void,
): Promise<boolean> {
  const m = raw as ExtraBotMsg;
  switch (m.type) {
    case "bot_secret_save":
      saveBotSecret(m.botId, m.origin, m.fields || {});
      reply({ type: "bot_secrets", botId: m.botId, origins: listBotSecretOrigins(m.botId) });
      return true;
    case "bot_secrets_list":
      reply({ type: "bot_secrets", botId: m.botId, origins: listBotSecretOrigins(m.botId) });
      return true;
    case "bot_secret_delete":
      deleteBotSecret(m.botId, m.origin);
      reply({ type: "bot_secrets", botId: m.botId, origins: listBotSecretOrigins(m.botId) });
      return true;
    case "handoff_list":
      reply({ type: "handoffs", items: listPendingHandoffs(m.botId) });
      return true;
    case "handoff_complete":
      reply({ type: "handoff_updated", item: completeSignInHandoff(m.id) });
      return true;
    case "handoff_cancel":
      reply({ type: "handoff_updated", item: cancelSignInHandoff(m.id) });
      return true;
    case "bot_spend_get":
      reply({ type: "bot_spend", botId: m.botId, spentUsd: botSpendThisMonth(m.botId) });
      return true;
    case "bot_bakeoff": {
      const results = await runModelBakeoff(m.prompt, m.models || [], async (model, p) => {
        const res = await runPoolTurn(p, model, { chatOnly: true });
        return { text: res.text, costUsd: res.usage.costUsd };
      });
      reply({ type: "bot_bakeoff_result", results });
      return true;
    }
    case "bot_cross_review": {
      const avail = (await probePoolStatus()).models;
      const reviewer = pickCrossFamilyReviewer(m.authorModel, avail);
      if (!reviewer) {
        reply({
          type: "bot_cross_review_result",
          ok: false,
          error: "No cross-family model available.",
        });
        return true;
      }
      const res = await runPoolTurn(
        `Critique this draft concisely for bugs, gaps, and edge cases:\n\n${m.text}`,
        reviewer,
        { chatOnly: true },
      );
      reply({ type: "bot_cross_review_result", ok: true, reviewer: res.model, text: res.text });
      return true;
    }
    case "bot_memory_list":
      reply({ type: "bot_memory", botId: m.botId, lines: listBotMemoryLines(m.botId) });
      return true;
    case "bot_memory_update":
      updateBotMemoryLine(m.botId, m.index, m.text);
      reply({ type: "bot_memory", botId: m.botId, lines: listBotMemoryLines(m.botId) });
      return true;
    case "bot_memory_delete":
      deleteBotMemoryLine(m.botId, m.index);
      reply({ type: "bot_memory", botId: m.botId, lines: listBotMemoryLines(m.botId) });
      return true;
    case "profile_facts_get":
      reply({ type: "profile_facts", facts: readProfileFacts() });
      return true;
    case "profile_fact_set":
      reply({ type: "profile_facts", facts: setProfileFact(m.key, m.value) });
      return true;
    case "profile_fact_delete":
      deleteProfileFact(m.key);
      reply({ type: "profile_facts", facts: readProfileFacts() });
      return true;
    case "skills_list":
      reply({ type: "skills", items: listBotSkills() });
      return true;
    case "skill_read":
      reply({ type: "skill_detail", skill: readBotSkill(m.slug) });
      return true;
    case "skill_save":
      reply({
        type: "skill_saved",
        skill: saveBotSkill(m.slug, m.content),
        items: listBotSkills(),
      });
      return true;
    case "skill_delete":
      deleteBotSkill(m.slug);
      reply({ type: "skills", items: listBotSkills() });
      return true;
    case "bot_set_primary":
      setPrimaryBot(m.botId);
      broadcastAll({ type: "bots_list", bots: listBots() });
      return true;
    case "bot_routine_suggest":
      reply({
        type: "bot_routine_suggestion",
        suggestion: suggestRoutineFromHistory(m.botId, m.recentPrompts || []),
      });
      return true;
    case "bot_groups_list":
      reply({ type: "bot_groups", groups: listBotGroups() });
      return true;
    case "bot_group_save":
      saveBotGroup(m.name, m.botIds || [], m.id);
      reply({ type: "bot_groups", groups: listBotGroups() });
      return true;
    case "bot_group_messages":
      reply({
        type: "bot_group_thread",
        groupId: m.groupId,
        messages: readGroupMessages(m.groupId),
      });
      return true;
    case "bot_group_send":
      appendGroupMessage(m.groupId, { sender: "You", role: "user", text: m.text });
      reply({
        type: "bot_group_thread",
        groupId: m.groupId,
        messages: readGroupMessages(m.groupId),
      });
      return true;
    case "bot_pages_list":
      reply({ type: "bot_pages", pages: listBotPages() });
      return true;
    case "bot_page_read":
      reply({ type: "bot_page", page: readBotPage(m.slug) });
      return true;
    case "bot_page_write":
      reply({ type: "bot_page", page: writeBotPage(m.slug, m.content), pages: listBotPages() });
      return true;
    case "bot_page_patch":
      reply({ type: "bot_page", page: patchBotPage(m.slug, m.target, m.replacement) });
      return true;
    case "connectors_list": {
      const creds = loadConnectorCredentials();
      const connectors = Object.values(CONNECTOR_TEMPLATES).map((t) => ({
        id: t.id,
        name: t.name,
        mcpEndpoint: creds[t.id]?.mcpEndpoint || t.mcpEndpoint,
        configured: Boolean(creds[t.id]?.accessToken || creds[t.id]?.clientId),
      }));
      reply({ type: "connectors", connectors });
      return true;
    }
    case "connector_auth_url": {
      const tpl = CONNECTOR_TEMPLATES[m.id];
      if (!tpl) {
        reply({
          type: "error",
          reason: "unknown_connector",
          detail: `Unknown connector: ${String(m.id)}`,
        });
        return true;
      }
      const pkce = buildPkceChallenge();
      const url = buildOAuthAuthorizeUrl(
        tpl,
        m.clientId,
        m.redirectUri,
        pkce.challenge,
        m.state || "iris",
      );
      reply({ type: "connector_auth", id: tpl.id, url, codeVerifier: pkce.verifier });
      return true;
    }
    case "connector_auth_exchange": {
      const out = await exchangeOAuthCode({
        connectorId: m.id,
        code: m.code,
        codeVerifier: m.codeVerifier,
        clientId: m.clientId,
        redirectUri: m.redirectUri,
        ...(m.clientSecret ? { clientSecret: m.clientSecret } : {}),
      });
      reply({ type: "connector_auth_done", ...out });
      return true;
    }
    case "document_save_desktop": {
      const safeName =
        basename(String(m.filename || "document.txt")).replace(/[<>:"/\\|?*]/g, "_") ||
        "document.txt";
      const dlDir = join(homedir(), "Downloads");
      mkdirSync(dlDir, { recursive: true });
      let target: string | null = join(dlDir, safeName);
      if (process.platform === "win32") {
        const ps = [
          "Add-Type -AssemblyName System.Windows.Forms;",
          "$f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point(-32000,-32000); $f.ShowInTaskbar = $false;",
          "$d = New-Object System.Windows.Forms.SaveFileDialog;",
          `$d.InitialDirectory = '${dlDir.replace(/'/g, "''")}';`,
          `$d.FileName = '${safeName.replace(/'/g, "''")}';`,
          "$d.Filter = 'All files (*.*)|*.*';",
          "$d.Title = 'Save Iris Document';",
          "if ($d.ShowDialog($f) -eq 'OK') { Write-Output $d.FileName } else { Write-Output '__CANCEL__' }",
          "$f.Dispose();",
        ].join(" ");
        try {
          const { stdout } = await execFileAsync(
            "powershell.exe",
            ["-NoProfile", "-STA", "-Command", ps],
            { windowsHide: false, timeout: 120_000 },
          );
          const picked = stdout.trim();
          if (picked === "__CANCEL__" || !picked) {
            reply({ type: "document_save_cancelled", filename: safeName });
            return true;
          }
          target = picked;
        } catch {
          /* fallback to Downloads if dialog fails */
        }
      }
      writeFileSync(target, Buffer.from(String(m.base64 || ""), "base64"));
      try {
        if (process.platform === "win32") {
          spawn("explorer.exe", ["/select,", target], {
            detached: true,
            stdio: "ignore",
          }).unref();
        } else if (process.platform === "darwin") {
          spawn("open", ["-R", target], { detached: true, stdio: "ignore" }).unref();
        } else {
          spawn("xdg-open", [dlDir], { detached: true, stdio: "ignore" }).unref();
        }
      } catch {
        /* ignore reveal errors */
      }
      reply({ type: "document_saved_desktop", filename: basename(target), path: target });
      return true;
    }
    case "bot_files_list": {
      const id = String(m.id || "");
      reply({ type: "bot_files", id, files: listBotWorkspaceAndDocs(id) });
      return true;
    }
    case "bot_file_get": {
      const id = String(m.id || "");
      const kind = m.kind === "document" ? "document" : "workspace";
      const view = await readBotFileForViewer(id, {
        kind,
        ...(typeof m.path === "string" ? { path: m.path } : {}),
        ...(typeof m.docId === "string" ? { docId: m.docId } : {}),
      });
      if (!view.ok) {
        reply({ type: "bot_file_error", id, error: view.error });
        return true;
      }
      reply({ type: "bot_file_data", id, ...view });
      return true;
    }
    case "bot_file_open": {
      const id = String(m.id || "");
      const kind = m.kind === "document" ? "document" : "workspace";
      const out = openBotFileInDefaultApp(id, {
        kind,
        ...(typeof m.path === "string" ? { path: m.path } : {}),
        ...(typeof m.docId === "string" ? { docId: m.docId } : {}),
        ...(m.resolveOnly === true ? { resolveOnly: true } : {}),
      });
      if (!out.ok) {
        reply({ type: "bot_file_error", id, error: out.error });
        return true;
      }
      reply({ type: "bot_file_opened", id, filename: out.filename, path: out.fullPath });
      return true;
    }
    default:
      return false;
  }
}
