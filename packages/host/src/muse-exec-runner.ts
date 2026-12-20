import { spawn } from "node:child_process";
import { killTree, minimalEnv, type AcpTurnHandle, type AcpTurnResult } from "@iris/adapter-acp";
import type { CliLegRunInput } from "./cli-leg-run.js";
import { getGithubAuthEnv } from "./github-auth.js";
import { buildMuseExecArgs, parseMuseJsonLine } from "./muse-leg.js";

/** Spawn `muse exec --json` directly (no shell) and adapt its JSONL stream into an `AcpTurnHandle`. */
export function runMuseExecTurn(input: CliLegRunInput): AcpTurnHandle {
  const model = input.configOptions?.find((o) => o.configId === "model")?.value ?? null;
  const args = buildMuseExecArgs({
    prompt: input.prompt,
    model,
    workspace: input.cwd,
    level: input.level,
  });
  const child = spawn(input.spec.command, args, {
    cwd: input.cwd,
    env: { ...minimalEnv(), ...getGithubAuthEnv() },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let cancelled = false;
  let timedOut = false;
  let buf = "";
  let stderr = "";
  let text = "";
  let sessionId: string | null = input.resumeSessionId ?? null;
  let usage: unknown = null;
  let stopReason = "end_turn";
  let lastError = "";
  const timer = setTimeout(
    () => {
      timedOut = true;
      if (child.pid) killTree(child.pid);
    },
    input.idleTimeoutMs ?? 12 * 60_000,
  );
  timer.unref?.();

  const onLine = (raw: string) => {
    const ev = parseMuseJsonLine(raw);
    if (ev.kind === "session") sessionId = ev.sessionId;
    else if (ev.kind === "usage") usage = ev.usage;
    else if (ev.kind === "error") lastError = ev.message;
    else if (ev.kind === "done") stopReason = ev.stopReason;
    else if (ev.kind === "tool") {
      input.onUpdate?.({
        sessionId: sessionId ?? "muse",
        update: { sessionUpdate: "tool_call", title: ev.title },
      });
    } else if (ev.kind === "text") {
      text += ev.text;
      input.onUpdate?.({
        sessionId: sessionId ?? "muse",
        update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: ev.text } },
      });
    }
  };

  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? "";
    for (const line of lines) onLine(line);
  });
  child.stderr?.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-4000);
  });

  const result = new Promise<AcpTurnResult>((resolve) => {
    let settled = false;
    const finish = (code: number | null, errMsg?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (buf.trim()) onLine(buf);
      if (cancelled) stopReason = "cancelled";
      else if (timedOut) stopReason = "timeout";
      else if (errMsg || lastError || (code !== null && code !== 0 && !text.trim())) {
        stopReason = "error";
        if (!text.trim())
          text = errMsg || lastError || stderr.trim() || `muse exited with code ${code}`;
      }
      resolve({
        stopReason,
        sessionId,
        resumed: Boolean(input.resumeSessionId),
        forked: false,
        canFork: false,
        text,
        usage,
        configErrors: [],
        permissions: [],
        quota: null,
        mediaSkipped: [],
        agent: { name: "muse", version: "exec" },
        lastMessageId: null,
      });
    };
    child.on("error", (err) => finish(null, err.message));
    child.on("close", (code) => finish(code));
  });

  return {
    result,
    pid: child.pid,
    cancel: () => {
      cancelled = true;
      if (child.pid) killTree(child.pid);
    },
  };
}
