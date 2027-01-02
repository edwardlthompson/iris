import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { pickArenaPair, runArenaPair } from "./arena-run.js";
import { requestPhoneApproval } from "./approvals.js";
import type { ApprovalLevel } from "./approval-ladder.js";
import {
  buildBugbotPrompt,
  buildFixPrompt,
  findingFromRequest,
  findingKey,
  formatBugbotFindings,
  parseBugbotFindings,
  type BugbotFinding,
} from "./bugbot-review.js";
import { runComputerAction, type ComputerActionInput } from "./computer-use.js";
import { nextStage, SPEC_STAGES, type SpecStage, type SpecTask } from "./spec-gates.js";
import {
  approveSpecOnDisk,
  createSpecOnDisk,
  editSpecOnDisk,
  listSpecSlugs,
  loadSpec,
  parseSpecTasks,
} from "./spec-gates-io.js";
import {
  defaultAuditRunner,
  formatAuditComment,
  postAuditComment,
  runPnpmAudit,
  type AuditRunner,
  type GhRunner,
} from "./security-scan.js";
import {
  addDeployWatch,
  confirmDeployRevert,
  defaultGitRun,
  deployWatchFile,
  loadDeployWatches,
  removeDeployWatch,
  type GitRun,
} from "./triggers/deploy-watch.js";
import {
  addScanSchedule,
  loadScanSchedules,
  removeScanSchedule,
  scanScheduleFile,
} from "./triggers/security-scan-schedule.js";
import {
  consentStatus,
  giveConsent,
  meetingConsentFile,
  revokeConsent,
} from "./meeting-consent-store.js";
import { listChatMetas, searchChatBodies, setChatMeta } from "./chat-meta.js";
import { createDraftPr, fetchFailedCiLogs, listRepoPrs, submitPrReview } from "./ci-autofix.js";
import {
  createDebugSession,
  getDebugSession,
  recordDebugHypothesis,
  recordDebugLog,
  summarizeDebugSession,
} from "./debug-session.js";
import {
  addDiffComment,
  computeWordDiff,
  listDiffComments,
  resolveDiffComment,
} from "./diff-comments.js";
import { clearInflightRun, listInflightRuns } from "./inflight-runs.js";
import { computeContextBreakdown } from "./context-breakdown.js";
import { summarizeEvalRegressions } from "./eval-regression.js";
import { evalPassRateGate, loadEvalBaseline, saveEvalBaseline } from "./eval-gate.js";
import { previewRewind } from "./rewind-preview.js";
import { checkpointFor, listRewindHunks, revertRewindHunk } from "./checkpoints.js";
import { readConnectorSettings, writeConnectorSettings } from "./connectors/config.js";
import {
  applyTrackerCredentials,
  trackerCredentialStatus,
} from "./connectors/tracker-credentials.js";
import { rankSkills } from "./skill-search.js";
import { discoverSkills, type DiscoveredSkill } from "./skill-loader.js";
import { subagentStatusView } from "./subagent-status.js";
import { createGoalRun, listGoalRuns, recordGoalPass } from "./goal-loop.js";
import {
  formatStatusline,
  listLoopJobs,
  parseLoopIntervalMs,
  startLoopJob,
  stopLoopJob,
} from "./loop-scheduler.js";
import { inspectGraphqlSchema, inspectOpenApiSpec } from "./openapi-inspect.js";
import { exportOtlpJson, listRecentTraces } from "./otel-trace.js";
import {
  buildPlanExecutionPrompt,
  readPlanHandoff,
  savePlanHandoff,
  transitionPlanHandoff,
} from "./plan-handoff.js";
import { listPluginStates, toggleIrisPlugin } from "./p2-platform.js";
import { deleteCustomMode, listCustomModes, saveCustomMode } from "./p2-session-modes.js";
import { runBestOfNRace } from "./pool-best-of-n.js";
import { inspectSqliteSchema, runReadOnlySqliteQuery } from "./pool-db.js";
import {
  discoverMcpToolDefinitions,
  getMcpPrompt,
  listMcpPrompts,
  listMcpResources,
  listMcpTools,
  readMcpResource,
} from "./pool-mcp.js";
import { buildSubagentResumePrompt, listSubagentThreads } from "./pool-subagent-background.js";
import { evaluateCommandPolicy } from "./pool-policy.js";
import { probePoolStatus, runPoolTurn } from "./pool-runtime.js";
import { structuralReplace, structuralSearch } from "./pool-structural-search.js";
import { runLockedCommand } from "./pool-tools.js";
import { listGitWorktrees, pruneGitWorktrees } from "./pool-worktree.js";
import { readPrReviewComments } from "./pr-review-comments.js";
import { checkRolloutHealth } from "./rollout-watch.js";
import { importChatSessionIntoPool, scanLocalChatSessions } from "./session-importer.js";
import { pruneOldCheckpoints } from "./supervisor/checkpoint.js";
import { addTeamTask, claimTeamTask, completeTeamTask, listTeamTasks } from "./team-board.js";
import { searchAvailableTools } from "./tool-search.js";
import { listTurnSnapshots } from "./turn-snapshot.js";
import { compareVisualBaseline, saveVisualBaseline } from "./visual-baseline.js";
import { lockedRepo } from "./workspace-lock.js";
import { readDiff } from "./workspace-file.js";
import { listMonorepoPackages, parseCodeWorkspaceFile } from "./workspace-multi.js";

const execFileAsync = promisify(execFile);

type Send = (payload: Record<string, unknown>) => void;

export type CodeExtraDeps = {
  root?: string;
  listCheckpoints?: (root: string) => Promise<Array<{ id: string; message: string; at?: number }>>;
  /** Runs one pool turn for the reviewer. Tests inject one; unset means runPoolTurn. */
  runTurn?:
    | ((
        prompt: string,
        opts: BugbotTurnOpts,
      ) => Promise<{ text?: string | undefined; model?: string | undefined }>)
    | undefined;
  /** Reads the working diff. Tests inject one; unset means readDiff. */
  readDiff?: ((root: string) => Promise<string | null>) | undefined;
  /** Runs `pnpm audit --json`. Tests inject one; unset means the real pnpm (GAP-06). */
  audit?: AuditRunner | undefined;
  /** Runs gh to post the audit comment. Tests inject one; unset means the real gh. */
  gh?: GhRunner | undefined;
  /** Runs git for a deploy revert. Tests inject one; unset means the real git (GAP-07). */
  git?: GitRun | undefined;
  /** Lists the skills the host can see. Tests inject one; unset means discoverSkills (STR-12). */
  skills?: ((root: string) => DiscoveredSkill[]) | undefined;
};

const DEPLOY_FILE_BROKEN = "The deploy watch file is unreadable. Fix or remove it first.";
const SCAN_FILE_BROKEN = "The scheduled scan file is unreadable. Fix or remove it first.";
const MEETING_FILE_BROKEN = "The meeting consent file is unreadable. Fix or remove it first.";

/** The fingerprint of the last diff reviewed in each repo. Kept in memory: a restart reviews again, which is safe. */
const lastReviewedDiff = new Map<string, string>();

/** The options a reviewer turn takes. A fix turn asks the owner about each tool call; the re-review is read-only. */
export type BugbotTurnOpts = {
  readOnly?: boolean | undefined;
  approval?: ApprovalLevel | undefined;
  maxToolSteps?: number | undefined;
  onApproval?: ((summary: string, detail?: string) => Promise<boolean>) | undefined;
};

async function defaultBugbotTurn(
  prompt: string,
  opts: BugbotTurnOpts,
): Promise<{ text?: string | undefined; model?: string | undefined }> {
  return runPoolTurn(prompt, undefined, opts);
}

async function defaultListGitCheckpoints(
  root: string,
): Promise<Array<{ id: string; message: string; at?: number }>> {
  try {
    const { stdout } = await execFileAsync(
      "git",
      [
        "for-each-ref",
        "--sort=-committerdate",
        "--format=%(refname:short)\t%(subject)\t%(committerdate:unix)",
        "refs/iris/checkpoints/",
      ],
      { cwd: root, windowsHide: true, timeout: 5_000 },
    );
    return stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, 25)
      .map((line) => {
        const [ref, subject, ts] = line.split("\t");
        const id = (ref || "")
          .replace(/^refs\/iris\/checkpoints\//, "")
          .replace(/\/(base|green)$/, "");
        return {
          id: id || ref || "",
          message: subject || id || "",
          ...(ts && Number.isFinite(Number(ts)) ? { at: Number(ts) * 1000 } : {}),
        };
      });
  } catch {
    return [];
  }
}

/** Handles previously unwired Code Bot WS messages (PR comments, Arena, Team Board, Inflight, Checkpoints, Shell, Side Q, Plugins, Modes, MCP inspect, Session import). */
export async function handleCodeExtraMessage(
  msg: { type: string } & Record<string, unknown>,
  send: Send,
  deps: CodeExtraDeps = {},
): Promise<boolean> {
  const root = deps.root ?? lockedRepo().path;
  switch (msg.type) {
    case "skill_search": {
      // Best matches for a task, so a large skill catalogue never goes to the model whole (STR-12).
      const query = String(msg.query || "").slice(0, 200);
      const list = (deps.skills ?? discoverSkills)(root);
      const matches = rankSkills(list, query).map((s) => ({
        name: s.name,
        description: s.description.slice(0, 200),
      }));
      send({ type: "skill_search_result", query, matches });
      return true;
    }
    case "subagent_status": {
      send({
        type: "subagent_status_result",
        ...subagentStatusView(listSubagentThreads(), Date.now()),
      });
      return true;
    }
    case "rewind_preview": {
      // Read only: lists what a rewind would change before anything is restored (STR-05).
      const rawId = msg.id;
      const id =
        typeof rawId === "string" && rawId.length > 0 && rawId.length <= 200 ? rawId : undefined;
      const res = await previewRewind(root, id, deps.git);
      send(
        res.ok
          ? {
              type: "rewind_preview_result",
              ok: true,
              checkpoint: {
                id: res.checkpoint.id,
                label: res.checkpoint.label,
                at: res.checkpoint.at,
              },
              changes: res.changes,
              total: res.total,
            }
          : { type: "rewind_preview_result", ok: false, error: res.error },
      );
      return true;
    }
    case "rewind_hunks": {
      // Read only: the hunks that differ from a checkpoint, for a per-hunk revert (STR-05).
      const cp = checkpointFor(root, typeof msg.id === "string" ? msg.id.slice(0, 200) : undefined);
      if (!cp) {
        send({
          type: "rewind_hunks_result",
          ok: false,
          error: "No checkpoint found for this repo.",
        });
        return true;
      }
      const listed = await listRewindHunks(root, cp.ref);
      send({
        type: "rewind_hunks_result",
        ok: true,
        checkpoint: { id: cp.id, label: cp.label, at: cp.at },
        hunks: listed.hunks,
        total: listed.total,
      });
      return true;
    }
    case "rewind_hunk_revert": {
      // Reverts one hunk to its checkpoint state. Nothing changes without confirm: true, and the tracked
      // edits are kept under refs/iris/recovery before any hunk is discarded (STR-05, R-03).
      const cp = checkpointFor(root, typeof msg.id === "string" ? msg.id.slice(0, 200) : undefined);
      if (!cp) {
        send({
          type: "rewind_hunk_revert_result",
          ok: false,
          error: "No checkpoint found for this repo.",
        });
        return true;
      }
      const path = typeof msg.path === "string" ? msg.path.slice(0, 500) : "";
      const index = typeof msg.index === "number" && Number.isInteger(msg.index) ? msg.index : 0;
      const fingerprint =
        typeof msg.fingerprint === "string" ? msg.fingerprint.slice(0, 64) : undefined;
      const res = await revertRewindHunk(root, cp.ref, {
        path,
        index,
        fingerprint,
        confirm: msg.confirm === true,
      });
      send({ type: "rewind_hunk_revert_result", checkpointId: cp.id, ...res });
      return true;
    }
    case "tracker_credentials_status": {
      // What the phone may show for Jira, Linear and Slack: set or not, and the site or channel. Never a token (FU-03).
      send({
        type: "tracker_credentials_status_result",
        ...trackerCredentialStatus(readConnectorSettings()),
      });
      return true;
    }
    case "tracker_credentials_save": {
      // Checks the fields, then writes connectors.json encrypted. A blank secret keeps the saved one (FU-03).
      const fields =
        msg.fields && typeof msg.fields === "object" && !Array.isArray(msg.fields)
          ? (msg.fields as Record<string, unknown>)
          : undefined;
      const checked = applyTrackerCredentials(readConnectorSettings(), {
        source: typeof msg.source === "string" ? msg.source : "",
        clear: msg.clear === true,
        fields,
      });
      if (!checked.ok) {
        send({ type: "tracker_credentials_save_result", ok: false, error: checked.error });
        return true;
      }
      try {
        writeConnectorSettings(checked.next);
        send({
          type: "tracker_credentials_save_result",
          ok: true,
          status: trackerCredentialStatus(checked.next),
        });
      } catch {
        send({
          type: "tracker_credentials_save_result",
          ok: false,
          error: "Could not write connectors.json.",
        });
      }
      return true;
    }
    case "eval_gate": {
      try {
        const baseline = loadEvalBaseline();
        if (!baseline) {
          send({
            type: "eval_gate_result",
            ok: false,
            error: "No eval baseline is saved yet. Save one with eval_baseline_save first.",
          });
          return true;
        }
        send({
          type: "eval_gate_result",
          ...evalPassRateGate(summarizeEvalRegressions(), baseline),
        });
      } catch (err) {
        send({
          type: "eval_gate_result",
          ok: false,
          error: `The eval baseline could not be read: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      return true;
    }
    case "eval_baseline_save": {
      // Changes what later gates compare against, so it needs the owner's confirm (STR-13).
      if (msg.confirm !== true) {
        send({
          type: "eval_baseline_save_result",
          ok: false,
          error: "Saving a baseline needs confirm: true from the owner.",
        });
        return true;
      }
      try {
        const current = summarizeEvalRegressions();
        saveEvalBaseline(current);
        send({ type: "eval_baseline_save_result", ok: true, models: current.length });
      } catch (err) {
        send({
          type: "eval_baseline_save_result",
          ok: false,
          error: `The baseline could not be saved: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      return true;
    }
    case "pr_review_comments": {
      const res = await readPrReviewComments(root);
      send({ type: "pr_review_comments_result", ...res });
      return true;
    }
    case "arena_run": {
      const prompt = String(msg.prompt || "").trim();
      if (!prompt) {
        send({ type: "arena_result", error: "Enter a prompt for the arena." });
        return true;
      }
      const status = await probePoolStatus().catch(() => ({ models: [] as string[] }));
      const pair = pickArenaPair(
        status.models,
        typeof msg.preferredModel === "string" ? msg.preferredModel : undefined,
      );
      if (!pair) {
        send({
          type: "arena_result",
          error: "Need at least two available pool models to run the arena.",
        });
        return true;
      }
      const { a, b } = await runArenaPair(prompt, pair, async (model, p) => {
        const out = await runPoolTurn(p, model, {
          readOnly: true,
          approval: "auto",
          maxToolSteps: 4,
        });
        return out.text || "";
      });
      send({ type: "arena_result", prompt, a, b });
      return true;
    }
    case "team_board_list": {
      send({ type: "team_board_result", tasks: listTeamTasks(root) });
      return true;
    }
    case "team_board_add": {
      const title = String(msg.title || "").trim();
      send({
        type: "team_board_result",
        tasks: title ? addTeamTask(root, title) : listTeamTasks(root),
      });
      return true;
    }
    case "team_board_claim": {
      const id = String(msg.id || "").trim();
      const owner = String(msg.owner || "owner").trim() || "owner";
      send({
        type: "team_board_result",
        tasks: id ? claimTeamTask(root, id, owner) : listTeamTasks(root),
      });
      return true;
    }
    case "team_board_done": {
      const id = String(msg.id || "").trim();
      send({
        type: "team_board_result",
        tasks: id ? completeTeamTask(root, id) : listTeamTasks(root),
      });
      return true;
    }
    case "inflight_runs_list": {
      send({ type: "inflight_runs_result", runs: listInflightRuns() });
      return true;
    }
    case "inflight_run_dismiss": {
      const id = String(msg.id || "").trim();
      if (id) clearInflightRun(id);
      send({ type: "inflight_runs_result", runs: listInflightRuns() });
      return true;
    }
    case "step_checkpoints_list": {
      const turnSnapshots = listTurnSnapshots();
      const turnCheckpoints = await (deps.listCheckpoints ?? defaultListGitCheckpoints)(root);
      const steps = turnSnapshots
        .filter((s) => typeof s.stepIndex === "number")
        .map((s) => ({
          id: s.id,
          stepIndex: s.stepIndex,
          toolName: s.toolName || "step",
          createdAt: s.createdAt,
        }));
      send({ type: "step_checkpoints_result", steps, turnCheckpoints, turnSnapshots });
      return true;
    }
    case "shell_exec": {
      const command = String(msg.command || "").trim();
      if (!command) {
        send({ type: "shell_exec_result", ok: false, output: "Empty command." });
        return true;
      }
      const policy = evaluateCommandPolicy(command, root);
      if (policy.decision === "deny") {
        send({
          type: "shell_exec_result",
          ok: false,
          output: `Blocked: ${policy.reason || "command denied by policy"}`,
        });
        return true;
      }
      const output = await runLockedCommand(command, root, { turbo: true });
      const ok = !output.startsWith("Command failed:") && !output.startsWith("Rejected:");
      try {
        const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
        mkdirSync(dir, { recursive: true });
        appendFileSync(
          join(dir, "shell-history.jsonl"),
          `${JSON.stringify({ at: Date.now(), command: command.slice(0, 500), ok })}\n`,
          "utf8",
        );
      } catch {
        /* ignore history write failure */
      }
      send({ type: "shell_exec_result", ok, output });
      return true;
    }
    case "side_question": {
      const prompt = String(msg.prompt || "").trim();
      if (!prompt) {
        send({ type: "side_question_result", ok: false, error: "Empty question." });
        return true;
      }
      try {
        const out = await runPoolTurn(prompt, undefined, {
          readOnly: true,
          approval: "auto",
          maxToolSteps: 4,
        });
        send({
          type: "side_question_result",
          ok: true,
          model: out.model,
          answer: out.text || "",
        });
      } catch (err) {
        send({
          type: "side_question_result",
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return true;
    }
    case "plugin_list": {
      send({ type: "plugin_list_result", plugins: listPluginStates() });
      return true;
    }
    case "plugin_toggle": {
      const name = String(msg.name || "").trim();
      const enabled = msg.enabled === true;
      const plugins = name ? toggleIrisPlugin(name, enabled) : listPluginStates();
      send({ type: "plugin_list_result", plugins });
      return true;
    }
    case "custom_modes_save": {
      const name = String(msg.name || "").trim();
      if (!name) {
        send({ type: "custom_modes_result", modes: listCustomModes() });
        return true;
      }
      const id =
        typeof msg.id === "string" && msg.id.trim()
          ? msg.id.trim()
          : `mode-${randomUUID().slice(0, 8)}`;
      const systemPrompt = String(msg.systemPrompt || "");
      const allowedTools = Array.isArray(msg.allowedTools)
        ? msg.allowedTools.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        : [];
      send({
        type: "custom_modes_result",
        modes: saveCustomMode({ id, name, systemPrompt, allowedTools }),
      });
      return true;
    }
    case "custom_modes_delete": {
      const id = String(msg.id || "").trim();
      send({
        type: "custom_modes_result",
        modes: id ? deleteCustomMode(id) : listCustomModes(),
      });
      return true;
    }
    case "mcp_tools_inspect": {
      const text = await listMcpTools(root);
      send({ type: "mcp_tools_result", text });
      return true;
    }
    case "session_scan_external": {
      send({ type: "session_scan_external_result", sessions: scanLocalChatSessions() });
      return true;
    }
    case "session_import": {
      try {
        let raw = typeof msg.raw === "string" ? msg.raw : "";
        if (!raw && typeof msg.filePath === "string" && existsSync(msg.filePath)) {
          raw = readFileSync(msg.filePath, "utf8");
        }
        if (!raw.trim()) {
          send({ type: "session_import_result", ok: false, error: "No session content provided." });
          return true;
        }
        const imported = importChatSessionIntoPool({
          raw,
          ...(typeof msg.title === "string" ? { title: msg.title } : {}),
        });
        send({ type: "session_import_result", ok: true, imported });
      } catch (err) {
        send({
          type: "session_import_result",
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return true;
    }
    case "worktrees_list": {
      send({ type: "worktrees_result", worktrees: await listGitWorktrees(root) });
      return true;
    }
    case "worktrees_prune": {
      const message = await pruneGitWorktrees(root);
      send({ type: "worktrees_result", message, worktrees: await listGitWorktrees(root) });
      return true;
    }
    case "checkpoints_prune": {
      const keep = typeof msg.keep === "number" ? Math.max(5, Math.round(msg.keep)) : 40;
      const pruned = await pruneOldCheckpoints(root, keep);
      send({ type: "checkpoints_pruned", pruned, keep });
      return true;
    }
    case "traces_list": {
      const limit = typeof msg.limit === "number" ? msg.limit : 50;
      send({ type: "traces_result", spans: listRecentTraces(limit) });
      return true;
    }
    case "traces_export": {
      send({ type: "traces_export_result", otlp: exportOtlpJson() });
      return true;
    }
    case "db_schema": {
      const dbPath = String(msg.path || "").trim();
      send({ type: "db_schema_result", ...inspectSqliteSchema(dbPath) });
      return true;
    }
    case "db_query": {
      const dbPath = String(msg.path || "").trim();
      const sql = String(msg.sql || "").trim();
      const maxRows = typeof msg.maxRows === "number" ? msg.maxRows : 100;
      send({ type: "db_query_result", ...runReadOnlySqliteQuery(dbPath, sql, maxRows) });
      return true;
    }
    case "pr_list": {
      send({ type: "pr_list_result", prs: await listRepoPrs(root) });
      return true;
    }
    case "ci_failed_logs": {
      const runId = typeof msg.runId === "string" ? msg.runId : undefined;
      send({ type: "ci_failed_logs_result", ...(await fetchFailedCiLogs(root, runId)) });
      return true;
    }
    case "pr_draft_create": {
      const title = String(msg.title || "").trim();
      const body = String(msg.body || "");
      const base = typeof msg.base === "string" ? msg.base : undefined;
      send({
        type: "pr_draft_result",
        ...(title
          ? await createDraftPr(root, title, body, base)
          : { ok: false, error: "Title required." }),
      });
      return true;
    }
    case "pr_review_submit": {
      const prNumber = Number(msg.prNumber);
      const ev = String(msg.event || "comment") as "comment" | "approve" | "request-changes";
      const body = String(msg.body || "");
      send({
        type: "pr_review_submit_result",
        ...(await submitPrReview(root, prNumber, ev, body)),
      });
      return true;
    }
    case "bugbot_fix": {
      const finding = findingFromRequest(msg.finding);
      if (!finding) {
        send({
          type: "bugbot_fix_result",
          ok: false,
          findings: [],
          text: "A fix needs a finding with a file, a line and a summary.",
        });
        return true;
      }
      const turn = deps.runTurn ?? defaultBugbotTurn;
      const diffOf = deps.readDiff ?? readDiff;
      try {
        // The fix is a normal turn: each tool call asks the owner first, as it does in chat.
        const fix = await turn(buildFixPrompt(finding), {
          approval: "ask",
          onApproval: (summary, detail) =>
            new Promise((resolve) => {
              const id = randomUUID();
              void requestPhoneApproval(id, () => {
                send({ type: "tool_approval", id, summary, ...(detail ? { detail } : {}) });
              }).then((decision) => resolve(/allow|accept|yes/i.test(decision)));
            }),
        });
        const diff = (await diffOf(root)) || "";
        if (!diff.trim()) {
          send({
            type: "bugbot_fix_result",
            ok: true,
            fixed: findingKey(finding),
            fixText: fix.text ?? "",
            findings: [],
            text: "The fix turn finished. No diff is left to re-review.",
          });
          return true;
        }
        // The re-review reads the diff as it is now, and it stays read-only.
        const review = await turn(buildBugbotPrompt(diff), {
          readOnly: true,
          approval: "auto",
          maxToolSteps: 2,
        });
        const findings: BugbotFinding[] = parseBugbotFindings(review.text || "");
        send({
          type: "bugbot_fix_result",
          ok: true,
          fixed: findingKey(finding),
          fixText: fix.text ?? "",
          findings,
          text: formatBugbotFindings(findings),
        });
      } catch (err) {
        send({
          type: "bugbot_fix_result",
          ok: false,
          findings: [],
          text: err instanceof Error ? err.message : String(err),
        });
      }
      return true;
    }
    case "bugbot_review": {
      const diff =
        typeof msg.diff === "string" && msg.diff.trim() ? msg.diff : (await readDiff(root)) || "";
      if (!diff.trim()) {
        send({ type: "bugbot_review_result", ok: true, findings: [], text: "No diff to review." });
        return true;
      }
      // A diff that was already reviewed is not sent again, unless the owner asks for a fresh review (STR-01).
      const fingerprint = createHash("sha256").update(diff).digest("hex").slice(0, 16);
      if (msg.force !== true && lastReviewedDiff.get(root) === fingerprint) {
        send({
          type: "bugbot_review_result",
          ok: true,
          skipped: true,
          findings: [],
          text: "This diff was reviewed already. Send force: true to review it again.",
        });
        return true;
      }
      const prompt = buildBugbotPrompt(diff);
      try {
        const out = await (deps.runTurn ?? defaultBugbotTurn)(prompt, {
          readOnly: true,
          approval: "auto",
          maxToolSteps: 2,
        });
        lastReviewedDiff.set(root, fingerprint);
        const findings = parseBugbotFindings(out.text || "");
        send({
          type: "bugbot_review_result",
          ok: true,
          model: out.model,
          findings,
          text: formatBugbotFindings(findings),
        });
      } catch (err) {
        send({
          type: "bugbot_review_result",
          ok: false,
          findings: [],
          text: err instanceof Error ? err.message : String(err),
        });
      }
      return true;
    }
    case "best_of_n_run": {
      const prompt = String(msg.prompt || "").trim();
      if (!prompt) {
        send({ type: "best_of_n_result", ok: false, error: "Prompt required." });
        return true;
      }
      const status = await probePoolStatus().catch(() => ({ models: [] as string[] }));
      const models = Array.isArray(msg.models)
        ? (msg.models as string[]).filter((m) => typeof m === "string" && m)
        : status.models.slice(0, 2);
      if (models.length < 2) {
        send({ type: "best_of_n_result", ok: false, error: "Need at least 2 models." });
        return true;
      }
      const results = await runBestOfNRace({
        models,
        prompt,
        repoRoot: root,
        runCandidate: async (model, wtPath) => {
          const out = await runPoolTurn(prompt, model, {
            cwd: wtPath,
            turbo: true,
            maxToolSteps: 12,
          });
          return { text: out.text || "" };
        },
      });
      send({ type: "best_of_n_result", ok: true, results });
      return true;
    }
    case "openapi_inspect": {
      const raw = String(msg.raw || "");
      send({ type: "openapi_inspect_result", ...inspectOpenApiSpec(raw) });
      return true;
    }
    case "graphql_inspect": {
      const sdl = String(msg.sdl || "");
      send({ type: "graphql_inspect_result", ...inspectGraphqlSchema(sdl) });
      return true;
    }
    case "context_breakdown": {
      send({ type: "context_breakdown_result", ...computeContextBreakdown(root) });
      return true;
    }
    case "shell_history": {
      const q = String(msg.query || "")
        .trim()
        .toLowerCase();
      const file = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "shell-history.jsonl");
      let rows: Array<{ at: number; command: string; ok: boolean }> = [];
      if (existsSync(file)) {
        try {
          rows = readFileSync(file, "utf8")
            .split(/\r?\n/)
            .filter(Boolean)
            .map((l) => JSON.parse(l) as { at: number; command: string; ok: boolean })
            .filter((r) => !q || r.command.toLowerCase().includes(q))
            .slice(-200)
            .reverse();
        } catch {
          rows = [];
        }
      }
      send({ type: "shell_history_result", entries: rows });
      return true;
    }
    case "debug_session_create": {
      const s = createDebugSession(String(msg.issue || ""));
      send({ type: "debug_session_result", session: s, summary: summarizeDebugSession(s.id) });
      return true;
    }
    case "debug_session_hypothesis": {
      const id = String(msg.id || "");
      const s = recordDebugHypothesis(
        id,
        String(msg.statement || ""),
        (msg.status as "open" | "confirmed" | "rejected") || "open",
        typeof msg.evidence === "string" ? msg.evidence : undefined,
      );
      send({
        type: "debug_session_result",
        session: s,
        summary: s ? summarizeDebugSession(id) : "Not found",
      });
      return true;
    }
    case "debug_session_log": {
      const id = String(msg.id || "");
      const s = recordDebugLog(id, String(msg.source || "app"), String(msg.message || ""));
      send({ type: "debug_session_result", session: s ?? getDebugSession(id) ?? null });
      return true;
    }
    case "structural_search": {
      send({
        type: "structural_search_result",
        matches: structuralSearch(root, String(msg.pattern || "")),
      });
      return true;
    }
    case "structural_replace": {
      send({
        type: "structural_replace_result",
        ...structuralReplace(
          root,
          String(msg.pattern || ""),
          String(msg.replacement || ""),
          msg.apply === true,
        ),
      });
      return true;
    }
    case "diff_comments_list": {
      send({ type: "diff_comments_result", comments: listDiffComments(root) });
      return true;
    }
    case "diff_comment_add": {
      send({
        type: "diff_comments_result",
        comments: addDiffComment(root, {
          file: String(msg.file || ""),
          line: Number(msg.line) || 1,
          body: String(msg.body || ""),
        }),
      });
      return true;
    }
    case "diff_comment_resolve": {
      send({
        type: "diff_comments_result",
        comments: resolveDiffComment(root, String(msg.id || ""), msg.resolved !== false),
      });
      return true;
    }
    case "word_diff": {
      send({
        type: "word_diff_result",
        spans: computeWordDiff(String(msg.before || ""), String(msg.after || "")),
      });
      return true;
    }
    case "rollout_check": {
      send({
        type: "rollout_check_result",
        ...(await checkRolloutHealth(String(msg.url || ""), {
          expectStatus: typeof msg.expectStatus === "number" ? msg.expectStatus : 200,
          ...(typeof msg.expectBodyContains === "string"
            ? { expectBodyContains: msg.expectBodyContains }
            : {}),
        })),
      });
      return true;
    }
    case "tool_search": {
      send({
        type: "tool_search_result",
        hits: searchAvailableTools(String(msg.query || "")),
      });
      return true;
    }
    case "visual_baseline_save": {
      send({
        type: "visual_baseline_result",
        ...saveVisualBaseline(String(msg.key || "default"), String(msg.path || "")),
      });
      return true;
    }
    case "visual_baseline_compare": {
      send({
        type: "visual_baseline_result",
        ...compareVisualBaseline(String(msg.key || "default"), String(msg.path || "")),
      });
      return true;
    }
    case "chat_meta_list": {
      send({ type: "chat_meta_result", chats: listChatMetas() });
      return true;
    }
    case "chat_meta_save": {
      const chatId = String(msg.chatId || "").trim();
      if (chatId) {
        setChatMeta(chatId, {
          ...(typeof msg.pinned === "boolean" ? { pinned: msg.pinned } : {}),
          ...(typeof msg.archived === "boolean" ? { archived: msg.archived } : {}),
          ...(typeof msg.folder === "string" ? { folder: msg.folder } : {}),
          ...(Array.isArray(msg.tags) ? { tags: msg.tags as string[] } : {}),
        });
      }
      send({ type: "chat_meta_result", chats: listChatMetas() });
      return true;
    }
    case "chat_body_search": {
      send({
        type: "chat_body_search_result",
        hits: searchChatBodies(String(msg.query || "")),
      });
      return true;
    }
    case "plan_handoff_save": {
      const steps = Array.isArray(msg.steps) ? msg.steps.map((s) => String(s)).filter(Boolean) : [];
      const plan = savePlanHandoff({
        chatId: String(msg.chatId || "unified"),
        title: String(msg.title || "Execution Plan"),
        steps,
        plannerLeg: typeof msg.plannerLeg === "string" ? msg.plannerLeg : undefined,
        executorLeg: typeof msg.executorLeg === "string" ? msg.executorLeg : undefined,
        isolatedWorktree: Boolean(msg.isolatedWorktree),
      });
      send({ type: "plan_handoff_result", plan });
      return true;
    }
    case "plan_handoff_transition": {
      const status = String(msg.status || "approved") as
        "draft" | "approved" | "executing" | "done" | "rejected";
      const plan = transitionPlanHandoff(String(msg.chatId || "unified"), status);
      send({
        type: "plan_handoff_result",
        plan,
        ...(plan && status === "approved"
          ? { executionPrompt: buildPlanExecutionPrompt(plan) }
          : {}),
      });
      return true;
    }
    case "plan_handoff_get": {
      send({
        type: "plan_handoff_result",
        plan: readPlanHandoff(String(msg.chatId || "unified")),
      });
      return true;
    }
    // Spec gates (GAP-03): a spec goes requirements, design, tasks. Each stage needs its own approval, in order.
    case "spec_list": {
      send({ type: "spec_list_result", slugs: listSpecSlugs(root) });
      return true;
    }
    case "spec_get": {
      const spec = loadSpec(root, String(msg.slug || ""));
      send({ type: "spec_result", ok: Boolean(spec), spec, next: spec ? nextStage(spec) : null });
      return true;
    }
    case "spec_create": {
      const res = createSpecOnDisk(
        root,
        { slug: String(msg.slug || ""), title: String(msg.title || "") },
        Date.now(),
      );
      send({ type: "spec_result", ...res, ok: !res.error });
      return true;
    }
    case "spec_edit": {
      const patch: { requirements?: string; design?: string; tasks?: SpecTask[] } = {};
      if (typeof msg.requirements === "string") patch.requirements = msg.requirements;
      if (typeof msg.design === "string") patch.design = msg.design;
      if (msg.tasks !== undefined) {
        const tasks = parseSpecTasks(msg.tasks);
        if (!tasks) {
          send({
            type: "spec_result",
            ok: false,
            error: "Tasks need a title, a scope and acceptance lines.",
          });
          return true;
        }
        patch.tasks = tasks;
      }
      const res = editSpecOnDisk(root, String(msg.slug || ""), patch, Date.now());
      send({ type: "spec_result", ...res, ok: !res.error });
      return true;
    }
    case "spec_approve": {
      const stage = String(msg.stage || "") as SpecStage;
      if (!SPEC_STAGES.includes(stage)) {
        send({
          type: "spec_result",
          ok: false,
          error: "A stage is requirements, design or tasks.",
        });
        return true;
      }
      const res = approveSpecOnDisk(root, String(msg.slug || ""), stage, Date.now());
      send({ type: "spec_result", ...res, ok: !res.error });
      return true;
    }
    // Security scan (GAP-06). The scan only reads. Posting the comment needs confirm: true from the owner.
    case "security_scan": {
      const res = await runPnpmAudit(root, deps.audit ?? defaultAuditRunner);
      send(
        res.ok
          ? {
              type: "security_scan_result",
              ok: true,
              total: res.findings.length,
              text: formatAuditComment(res.findings),
            }
          : { type: "security_scan_result", ok: false, error: res.error },
      );
      return true;
    }
    case "security_scan_post": {
      if (msg.confirm !== true) {
        send({
          type: "security_scan_post_result",
          ok: false,
          error: "Posting needs confirm: true from the owner.",
        });
        return true;
      }
      const res = await runPnpmAudit(root, deps.audit ?? defaultAuditRunner);
      if (!res.ok) {
        send({ type: "security_scan_post_result", ok: false, error: res.error });
        return true;
      }
      const posted = await postAuditComment(
        Number(msg.pr),
        formatAuditComment(res.findings),
        deps.gh,
      );
      send({ type: "security_scan_post_result", ...posted });
      return true;
    }
    // Meeting audio consent (GAP-08). A consent is needed before any capture, and it covers one meeting for 24 hours.
    // The host records it and says whether a capture may start. It captures nothing itself.
    case "meeting_consent_give": {
      try {
        const res = giveConsent(meetingConsentFile(), msg.consent ?? {}, Date.now());
        send({ type: "meeting_consent_result", ...res });
      } catch {
        send({ type: "meeting_consent_result", ok: false, error: MEETING_FILE_BROKEN });
      }
      return true;
    }
    case "meeting_consent_status": {
      try {
        send({
          type: "meeting_consent_result",
          ok: true,
          ...consentStatus(meetingConsentFile(), String(msg.meetingId || ""), Date.now()),
        });
      } catch {
        send({ type: "meeting_consent_result", ok: false, error: MEETING_FILE_BROKEN });
      }
      return true;
    }
    case "meeting_consent_revoke": {
      try {
        const removed = revokeConsent(meetingConsentFile(), String(msg.meetingId || ""));
        send(
          removed
            ? { type: "meeting_consent_result", ok: true }
            : {
                type: "meeting_consent_result",
                ok: false,
                error: "No consent is on record for that meeting.",
              },
        );
      } catch {
        send({ type: "meeting_consent_result", ok: false, error: MEETING_FILE_BROKEN });
      }
      return true;
    }
    // Scheduled dependency scan (FU-04). A scheduled run only reads, and it proposes a comment. Posting still needs
    // security_scan_post with confirm: true, so nothing reaches a PR without the owner.
    case "security_scan_schedule_list": {
      try {
        send({
          type: "security_scan_schedule_result",
          ok: true,
          schedules: loadScanSchedules(scanScheduleFile()),
        });
      } catch {
        send({ type: "security_scan_schedule_result", ok: false, error: SCAN_FILE_BROKEN });
      }
      return true;
    }
    case "security_scan_schedule_add": {
      const res = addScanSchedule(
        scanScheduleFile(),
        { root: String(msg.root || ""), pr: Number(msg.pr), everyHours: Number(msg.everyHours) },
        Date.now(),
      );
      send(
        res.ok
          ? { type: "security_scan_schedule_result", ok: true, schedule: res.schedule }
          : { type: "security_scan_schedule_result", ok: false, error: res.error },
      );
      return true;
    }
    case "security_scan_schedule_remove": {
      try {
        const removed = removeScanSchedule(scanScheduleFile(), String(msg.id || ""));
        send(
          removed
            ? { type: "security_scan_schedule_result", ok: true }
            : {
                type: "security_scan_schedule_result",
                ok: false,
                error: "No scheduled scan has that id.",
              },
        );
      } catch {
        send({ type: "security_scan_schedule_result", ok: false, error: SCAN_FILE_BROKEN });
      }
      return true;
    }
    // Post-deploy watch (GAP-07). Nothing is reverted until the owner sends confirm: true for a regressed watch.
    case "deploy_watch_list": {
      try {
        send({
          type: "deploy_watch_result",
          ok: true,
          watches: loadDeployWatches(deployWatchFile()),
        });
      } catch {
        send({ type: "deploy_watch_result", ok: false, error: DEPLOY_FILE_BROKEN });
      }
      return true;
    }
    case "deploy_watch_add": {
      const repo = typeof msg.repo === "string" && msg.repo.trim() ? msg.repo.trim() : undefined;
      let sha =
        typeof msg.deployedSha === "string" && msg.deployedSha.trim()
          ? msg.deployedSha.trim()
          : undefined;
      if (!sha && repo && isAbsolute(repo)) {
        try {
          sha = (await (deps.git ?? defaultGitRun)(resolve(repo), ["rev-parse", "HEAD"])).trim();
        } catch {
          sha = undefined;
        }
      }
      try {
        const res = addDeployWatch(
          deployWatchFile(),
          {
            url: String(msg.url || ""),
            repo,
            deployedSha: sha,
            failuresToRegress:
              typeof msg.failuresToRegress === "number" ? msg.failuresToRegress : undefined,
          },
          Date.now(),
        );
        send({ type: "deploy_watch_result", ok: !res.error, ...res });
      } catch {
        send({ type: "deploy_watch_result", ok: false, error: DEPLOY_FILE_BROKEN });
      }
      return true;
    }
    case "deploy_watch_remove": {
      try {
        const removed = removeDeployWatch(deployWatchFile(), String(msg.id || ""));
        send(
          removed
            ? { type: "deploy_watch_result", ok: true }
            : { type: "deploy_watch_result", ok: false, error: "No deploy watch has that id." },
        );
      } catch {
        send({ type: "deploy_watch_result", ok: false, error: DEPLOY_FILE_BROKEN });
      }
      return true;
    }
    case "deploy_revert_confirm": {
      if (msg.confirm !== true) {
        send({
          type: "deploy_revert_result",
          ok: false,
          error: "A revert needs confirm: true from the owner.",
        });
        return true;
      }
      try {
        const res = await confirmDeployRevert(
          deployWatchFile(),
          String(msg.id || ""),
          Date.now(),
          deps.git ?? defaultGitRun,
        );
        send({ type: "deploy_revert_result", ...res });
      } catch {
        send({ type: "deploy_revert_result", ok: false, error: DEPLOY_FILE_BROKEN });
      }
      return true;
    }
    // A PR review comment becomes one fix turn, through the same approval path as a reviewer finding (STR-09).
    case "pr_comment_fix": {
      return handleCodeExtraMessage(
        {
          type: "bugbot_fix",
          finding: {
            file: String(msg.path || ""),
            line: Number(msg.line),
            category: "review",
            summary: String(msg.body || "").slice(0, 500),
          },
        },
        send,
        deps,
      );
    }
    case "goal_run_create": {
      const criteria = Array.isArray(msg.criteria)
        ? msg.criteria.map((c) => String(c)).filter(Boolean)
        : [];
      const goal = createGoalRun({
        objective: String(msg.objective || ""),
        criteria,
        budgetUsd: Number(msg.budgetUsd ?? 2),
        maxPasses: Number(msg.maxPasses ?? 5),
      });
      send({ type: "goal_run_result", goal, runs: listGoalRuns() });
      return true;
    }
    case "goal_run_pass": {
      const goal = recordGoalPass(String(msg.id || ""), {
        spentDeltaUsd: Number(msg.spentDeltaUsd ?? 0),
        results: (msg.results as Record<string, { passed: boolean; evidence?: string }>) || {},
      });
      send({ type: "goal_run_result", goal, runs: listGoalRuns() });
      return true;
    }
    case "goal_run_list": {
      send({ type: "goal_run_result", runs: listGoalRuns() });
      return true;
    }
    case "workspace_roots": {
      const file = String(msg.file || "");
      send({ type: "workspace_roots_result", roots: file ? parseCodeWorkspaceFile(file) : [] });
      return true;
    }
    case "workspace_packages": {
      send({ type: "workspace_packages_result", packages: listMonorepoPackages(root) });
      return true;
    }
    case "loop_start": {
      const cmd = String(msg.command || "").trim();
      const policy = evaluateCommandPolicy(cmd, root);
      if (!cmd || policy.decision === "deny") {
        send({ type: "loop_result", ok: false, error: policy.reason || "Empty command" });
        return true;
      }
      const job = startLoopJob(parseLoopIntervalMs(String(msg.interval || "60s")), cmd, root);
      send({ type: "loop_result", ok: true, job, jobs: listLoopJobs() });
      return true;
    }
    case "loop_stop": {
      const ok = stopLoopJob(String(msg.id || ""));
      send({ type: "loop_result", ok, jobs: listLoopJobs() });
      return true;
    }
    case "loop_list": {
      send({ type: "loop_result", ok: true, jobs: listLoopJobs() });
      return true;
    }
    case "statusline_get": {
      const bd = computeContextBreakdown(root);
      let branch = "";
      try {
        const { stdout } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
          cwd: root,
          windowsHide: true,
          timeout: 4_000,
        });
        branch = stdout.trim();
      } catch {
        branch = "detached";
      }
      send({
        type: "statusline_result",
        text: formatStatusline({
          branch,
          estContextTokens: bd.estTotalTokens,
          daySpendUsd: 0,
          activeLoops: listLoopJobs().length,
        }),
      });
      return true;
    }
    case "eval_regression_summary": {
      send({ type: "eval_regression_result", models: summarizeEvalRegressions() });
      return true;
    }
    case "mcp_resources_list": {
      send({ type: "mcp_resources_result", resources: await listMcpResources(root) });
      return true;
    }
    case "mcp_resource_read": {
      const content = await readMcpResource(String(msg.server || ""), String(msg.uri || ""), root);
      send({ type: "mcp_resource_result", server: msg.server, uri: msg.uri, content });
      return true;
    }
    case "mcp_prompts_list": {
      send({ type: "mcp_prompts_result", prompts: await listMcpPrompts(root) });
      return true;
    }
    case "mcp_prompt_get": {
      const text = await getMcpPrompt(
        String(msg.server || ""),
        String(msg.name || ""),
        (msg.args as Record<string, string>) || {},
        root,
      );
      send({ type: "mcp_prompt_result", server: msg.server, name: msg.name, text });
      return true;
    }
    case "subagents_list": {
      send({ type: "subagents_result", threads: listSubagentThreads() });
      return true;
    }
    case "subagent_resume_prompt": {
      const prompt = buildSubagentResumePrompt(
        String(msg.id || ""),
        String(msg.followUp || "Continue."),
      );
      send({ type: "subagent_resume_result", ok: Boolean(prompt), prompt });
      return true;
    }
    case "mcp_tools_native": {
      send({ type: "mcp_tools_native_result", tools: await discoverMcpToolDefinitions(root) });
      return true;
    }
    case "computer_action": {
      const res = await runComputerAction({
        action: String(msg.action || "screenshot") as ComputerActionInput["action"],
        x: typeof msg.x === "number" ? msg.x : undefined,
        y: typeof msg.y === "number" ? msg.y : undefined,
        text: typeof msg.text === "string" ? msg.text : undefined,
        delta: typeof msg.delta === "number" ? msg.delta : undefined,
        approved: msg.approved === true,
      });
      send({ type: "computer_action_result", ...res });
      return true;
    }
    default:
      return false;
  }
}
