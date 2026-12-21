import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { pickArenaPair, runArenaPair } from "./arena-run.js";
import { buildBugbotPrompt, formatBugbotFindings, parseBugbotFindings } from "./bugbot-review.js";
import { runComputerAction, type ComputerActionInput } from "./computer-use.js";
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
};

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
    case "bugbot_review": {
      const diff =
        typeof msg.diff === "string" && msg.diff.trim() ? msg.diff : (await readDiff(root)) || "";
      if (!diff.trim()) {
        send({ type: "bugbot_review_result", ok: true, findings: [], text: "No diff to review." });
        return true;
      }
      const prompt = buildBugbotPrompt(diff);
      try {
        const out = await runPoolTurn(prompt, undefined, {
          readOnly: true,
          approval: "auto",
          maxToolSteps: 2,
        });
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
