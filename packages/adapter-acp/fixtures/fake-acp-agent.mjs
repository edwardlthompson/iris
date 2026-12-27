// A small ACP agent for tests. It runs as a real child process over stdio.
// Prompt text picks the behaviour:
//   "echo:<text>"  streams the text back and ends the turn
//   "perm"         asks for permission (execute) and reports the chosen option
//   "ask"          sends an unsupported agent request (cursor/ask_question) and reports the error reply
//   "hang"         never answers the prompt (only session/cancel ends it)
//   "pid"          reports its own process id
//   "media"        reports the non-text blocks of the prompt (type and MIME type). FAKE_REJECT_MEDIA=1 answers -32602.
// Env: FAKE_AGENT_NAME / FAKE_AGENT_VERSION set agentInfo; FAKE_PROMPT_AUDIO=1 advertises promptCapabilities.audio.
import { createInterface } from "node:readline";

const out = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const NO_FORK = process.env.FAKE_NO_FORK === "1" || process.argv.includes("--no-fork");
const sessions = new Set(["fake-1"]);
let nextAgentId = 1000;
const waiting = new Map();
let cancelled = false;
let pendingPrompt = null;
const configs = {};

function reply(id, result) {
  out({ jsonrpc: "2.0", id, result });
}
function fail(id, code, message) {
  out({ jsonrpc: "2.0", id, error: { code, message } });
}
function update(sessionId, u) {
  out({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update: u } });
}
function askClient(method, params) {
  const id = nextAgentId++;
  out({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve) => waiting.set(id, resolve));
}

async function prompt(id, params) {
  // The host appends a profile and policy block after the user's text (blank line first). Match on the user's text only.
  const text = (params.prompt.find((p) => p.type === "text")?.text ?? "").split("\n\n")[0];
  pendingPrompt = id;
  if (text === "hang") return;
  if (text === "media") {
    const extra = params.prompt.filter((p) => p.type !== "text");
    if (extra.length && process.env.FAKE_REJECT_MEDIA === "1") {
      pendingPrompt = null;
      return fail(id, -32602, "unsupported media in prompt");
    }
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: `media:${extra.map((p) => `${p.type}:${p.mimeType ?? p.resource?.mimeType ?? ""}`).join(",") || "none"}`,
      },
    });
  }
  if (text === "config") {
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: `config:${JSON.stringify(configs)}` },
    });
  }
  if (text === "pid") {
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: `pid:${process.pid}` },
    });
  }
  // "env:NAME" streams back the value of NAME in this process's environment, so a test can see what a leg received.
  if (text.startsWith("env:")) {
    const name = text.slice(4).trim();
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: `${name}=${process.env[name] ?? ""}` },
    });
  }
  if (text.startsWith("echo:")) {
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text },
    });
  }
  if (text === "perm") {
    const toolCallId = "tool_1";
    update(params.sessionId, {
      sessionUpdate: "tool_call",
      toolCallId,
      title: "npm test",
      kind: "execute",
      status: "pending",
    });
    const answer = await askClient("session/request_permission", {
      sessionId: params.sessionId,
      toolCall: { toolCallId, title: "npm test", kind: "execute" },
      options: [
        { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
        { optionId: "allow-always", name: "Always allow", kind: "allow_always" },
        { optionId: "reject-once", name: "Reject", kind: "reject_once" },
      ],
    });
    const chosen = answer?.outcome?.optionId ?? answer?.outcome?.outcome ?? "none";
    update(params.sessionId, {
      sessionUpdate: "tool_call_update",
      toolCallId,
      status: chosen === "allow-once" ? "completed" : "failed",
    });
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: `outcome:${chosen}` },
    });
  }
  if (text === "ask") {
    const answer = await askClient("cursor/ask_question", {
      sessionId: params.sessionId,
      question: "Proceed?",
    });
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: answer?.error ? `asked:${answer.error.code}` : "asked:answered",
      },
    });
  }
  if (text === "split") {
    // A tool call between two messages. The reply must keep the two sentences apart.
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "Running the tests." },
    });
    update(params.sessionId, {
      sessionUpdate: "tool_call",
      toolCallId: "tool_2",
      title: "npm test",
      kind: "execute",
      status: "pending",
    });
    update(params.sessionId, {
      sessionUpdate: "tool_call_update",
      toolCallId: "tool_2",
      status: "completed",
    });
    update(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "0 failures." },
    });
  }
  if (cancelled) return;
  if (text === "meta-usage") {
    // Grok reports its usage under _meta and leaves the top-level usage out.
    reply(id, {
      stopReason: "end_turn",
      _meta: {
        usage: { inputTokens: 7, outputTokens: 4, totalTokens: 11, costUsdTicks: 100000000 },
      },
    });
    pendingPrompt = null;
    return;
  }
  reply(id, {
    stopReason: cancelled ? "cancelled" : "end_turn",
    usage: { inputTokens: 3, outputTokens: 2 },
  });
  pendingPrompt = null;
}

function handle(msg) {
  if (msg.method === undefined && msg.id !== undefined) {
    const resolve = waiting.get(msg.id);
    if (resolve) {
      waiting.delete(msg.id);
      resolve(msg.error ? { error: msg.error } : msg.result);
    }
    return;
  }
  const { id, method, params = {} } = msg;
  if (method === "session/cancel") {
    cancelled = true;
    if (pendingPrompt !== null) {
      reply(pendingPrompt, { stopReason: "cancelled" });
      pendingPrompt = null;
    }
    return;
  }
  switch (method) {
    case "initialize":
      return reply(id, {
        protocolVersion: 1,
        agentInfo: {
          name: process.env.FAKE_AGENT_NAME ?? "fake-acp-agent",
          version: process.env.FAKE_AGENT_VERSION ?? "0.0.0",
        },
        agentCapabilities: {
          loadSession: true,
          ...(NO_FORK ? {} : { sessionCapabilities: { fork: {} } }),
          ...(process.env.FAKE_PROMPT_AUDIO === "1"
            ? { promptCapabilities: { audio: true, embeddedContext: true } }
            : {}),
        },
        authMethods: [{ id: "test_login", name: "Test login" }],
      });
    case "authenticate":
      if (process.env.FAKE_AUTH_FAIL === "1") return fail(id, -32000, "not logged in");
      return reply(id, {});
    case "session/new": {
      const sessionId = "fake-1";
      sessions.add(sessionId);
      return reply(id, {
        sessionId,
        modes: { currentModeId: "agent", availableModes: [{ id: "agent" }, { id: "ask" }] },
        models: {
          currentModelId: "default[]",
          availableModels: [{ modelId: "default[]" }, { modelId: "fast-model" }],
        },
      });
    }
    case "session/load":
      if (!sessions.has(params.sessionId)) return fail(id, -32002, "unknown session");
      // Like real agents, replay the earlier conversation as updates before answering.
      update(params.sessionId, {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "history" },
      });
      return reply(id, {});
    case "session/fork": {
      if (NO_FORK) return fail(id, -32601, "method not found: session/fork");
      if (!sessions.has(params.sessionId)) return fail(id, -32002, "unknown session");
      const sessionId = `${params.sessionId}-fork`;
      sessions.add(sessionId);
      return reply(id, { sessionId });
    }
    case "session/set_mode":
      if (params.modeId === "plan" && process.env.FAKE_REJECT_PLAN === "1")
        return fail(id, -32602, "Plan mode is not available here");
      return reply(id, {});
    case "session/set_config_option":
      if (String(params.value).startsWith("bad"))
        return fail(id, -32602, `Invalid model value: ${params.value}`);
      configs[params.configId] = params.value;
      return reply(id, {});
    case "session/prompt":
      cancelled = false;
      return void prompt(id, params);
    default:
      return fail(id, -32601, `method not found: ${method}`);
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  try {
    handle(JSON.parse(line));
  } catch {
    /* ignore malformed input */
  }
});
