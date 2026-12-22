/**
 * Tier 0 Deterministic Adversarial Controller Traps (#167).
 * Exercises the real local-model resolver, dynamic hardware budgeter, native Ollama adapter,
 * schema tightening, pure-TS JSON healer, XML/reasoning tool-call parser, ledger sync,
 * boundary-safe condenser, 5-class StuckDetector, Hashline anchors, and read-before-edit guards
 * with zero GPU / zero network flakiness.
 */

import { describe, expect, it } from "vitest";
import {
  parseModelRef,
  isLocalModelId,
  ollamaBaseUrl,
  isEmbeddingOnlyModelName,
} from "../../local-model-ref.js";
import {
  computeDynamicLocalBudget,
  shouldThinkForLocalTurn,
  type OllamaModelMeta,
} from "../../local-hardware-budget.js";
import { postOllamaChatStream, discoverLocalModels } from "../../ollama-native.js";
import {
  healJsonText,
  parseTextToolCalls,
  repairToolCallArguments,
  hasMalformedTextToolCall,
} from "../../pool-tool-repair.js";
import { ledgerEntries } from "../../pool-guard-ledger.js";
import { buildWindowsJobWrapperScript, stripPowerShellClixml } from "../../os-sandbox.js";
import { checkClaims } from "../../pool-guard-evidence.js";
import {
  capReadResultForLocal,
  compactMessages,
  CondensationLoopBreaker,
  messageChars,
  safeTrimForOverflow,
  type CompactableMessage,
} from "../../pool-compact.js";
import { repeatedFailure, StuckDetector } from "../../pool-guard-repeat.js";
import { buildCompactLocalSystemPrompt } from "../../pool-local-prompt.js";
import {
  selectLocalTools,
  selectScopedTools,
  needsEditToolsForChat,
  POOL_TOOLS,
  CHAT_ONLY_TOOLS,
} from "../../pool-tools.js";
import { applyHashlinePatch, formatHashlineRead } from "../../pool-hashline.js";
import {
  buildOllamaStrictTools,
  enforceReadBeforeEdit,
  isSmallOrLocalModel,
  pickDistinctPlannerModel,
} from "../local-profile.js";
import { runCrossModelAdversaryGate } from "../adversary.js";
import { fenceWorkerClaim } from "../audit-packet.js";
import { evaluateSystemOneDeterministic } from "../systemone-fallback.js";
import { outOfTokens } from "../../token-handoff.js";
import { PRE_BODY_STAGES } from "../pipeline-prebody.js";
import { createPipelineCounters } from "../pipeline.js";

function baseMeta(over: Partial<OllamaModelMeta> = {}): OllamaModelMeta {
  return {
    model: "custom-coder:35b-a3b",
    sizeBytes: 17 * 1024 * 1024 * 1024,
    loadedSizeBytes: null,
    loadedVramBytes: null,
    loadedContextLength: null,
    nativeContextLength: 131_072,
    parameterBillions: 35,
    capabilities: ["completion", "tools", "thinking"],
    supportsThinking: true,
    supportsTools: true,
    supportsVision: false,
    defaultTemperature: 1,
    defaultPresencePenalty: 1.5,
    defaultTopK: 20,
    defaultTopP: 0.95,
    ...over,
  };
}

describe("Tier 0 Local Agent Adversarial Controller Traps", () => {
  it("T1: normalizes ollama:, ollama/, pool:ollama/, lmstudio:, and local: uniformly", () => {
    for (const id of [
      "ollama:qwen3.5:35b-a3b",
      "ollama/qwen3.5:35b-a3b",
      "pool:ollama/qwen3.5:35b-a3b",
      "local:qwen3.5:35b-a3b",
    ]) {
      const ref = parseModelRef(id);
      expect(ref.provider).toBe("ollama");
      expect(ref.rawModel).toBe("qwen3.5:35b-a3b");
      expect(ref.canonical).toBe("ollama:qwen3.5:35b-a3b");
      expect(ref.isLocal).toBe(true);
      expect(ref.supportsCacheControl).toBe(false);
      expect(isSmallOrLocalModel(id)).toBe(true);
    }
    const lms = parseModelRef("pool:lmstudio/devstral-small");
    expect(lms.provider).toBe("lmstudio");
    expect(lms.canonical).toBe("lmstudio:devstral-small");
    expect(isLocalModelId("lmstudio:devstral-small")).toBe(true);
    expect(ollamaBaseUrl({ OLLAMA_HOST: "0.0.0.0:11434" })).toBe("http://127.0.0.1:11434");
  });

  it("T2: adapts dynamically across dedicated GPU, Apple unified memory, and CPU-only hosts", () => {
    const gpu24 = computeDynamicLocalBudget(
      {
        gpu: { vendor: "nvidia", name: "GPU-24G", vramTotalMb: 24576, vramFreeMb: 20000 },
        ramMb: 65536,
        cpuCores: 16,
        arch: "x64",
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      },
      40000,
      baseMeta({ sizeBytes: 17 * 1024 ** 3 }),
      { OLLAMA_KV_CACHE_TYPE: "q8_0" },
    );
    expect(gpu24.mode).toBe("gpu");
    expect(gpu24.numCtx).toBeGreaterThanOrEqual(4096);
    expect(gpu24.numCtx).toBeLessThanOrEqual(32768);
    expect(gpu24.thinkForAct).toBe(false);
    expect(gpu24.thinkForPlan).toBe(true);

    const lowVram = computeDynamicLocalBudget(
      {
        gpu: { vendor: "nvidia", name: "GPU-8G", vramTotalMb: 8192, vramFreeMb: 6000 },
        ramMb: 16384,
        cpuCores: 8,
        arch: "x64",
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      },
      10000,
      baseMeta({ sizeBytes: 17 * 1024 ** 3 }),
    );
    expect(lowVram.mode).toBe("cpu");
    expect(lowVram.preTokenTimeoutMs).toBeGreaterThanOrEqual(120_000);

    const apple = computeDynamicLocalBudget(
      {
        gpu: { vendor: "apple", name: "Apple silicon", vramTotalMb: 49152, vramFreeMb: null },
        ramMb: 49152,
        cpuCores: 12,
        arch: "arm64",
        unifiedMemory: true,
        freeDiskMb: null,
        probedAt: 0,
      },
      36000,
      baseMeta({ sizeBytes: 12 * 1024 ** 3 }),
    );
    expect(apple.mode).toBe("unified");
    expect(apple.numCtx).toBeGreaterThanOrEqual(16384);

    // Warm 100%-GPU model whose disk file exceeds loaded VRAM (e.g. bundled vision projector)
    // stays in GPU mode and upgrades past a cramped 4K default ctx when headroom allows.
    const warmGpu = computeDynamicLocalBudget(
      {
        gpu: { vendor: "nvidia", name: "GPU-24G", vramTotalMb: 24564, vramFreeMb: 2635 },
        ramMb: 65536,
        cpuCores: 16,
        arch: "x64",
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      },
      40000,
      baseMeta({
        sizeBytes: 17_479_000_000,
        loadedSizeBytes: 16_528_000_000,
        loadedVramBytes: 16_528_000_000,
        loadedContextLength: 4096,
      }),
      { OLLAMA_KV_CACHE_TYPE: "q8_0" },
    );
    expect(warmGpu.mode).toBe("gpu");
    expect(warmGpu.numCtx).toBeGreaterThanOrEqual(8192);
  });

  it("T3: never sends think flag to non-thinking models and sends num_ctx/keep_alive/think:false to thinking models", async () => {
    const payloads: Array<Record<string, unknown>> = [];
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body || "{}")) as Record<string, unknown>);
      const ndjson = `${JSON.stringify({ message: { content: "ok" }, prompt_eval_count: 10, eval_count: 2, done: true, done_reason: "stop" })}\n`;
      return new Response(ndjson, { status: 200 });
    }) as typeof fetch;

    const hw = {
      gpu: null,
      ramMb: 32768,
      cpuCores: 8,
      arch: "x64",
      unifiedMemory: false,
      freeDiskMb: null,
      probedAt: 0,
    };
    const bThink = computeDynamicLocalBudget(hw, 24000, baseMeta({ supportsThinking: true }));
    await postOllamaChatStream({
      base: "http://127.0.0.1:11434",
      model: "m:27b",
      messages: [
        {
          role: "system",
          content: [{ type: "text", text: "sys", cache_control: { type: "ephemeral" } }],
        },
        { role: "user", content: "hi" },
      ],
      budget: bThink,
      fetchImpl: fakeFetch,
    });
    expect(payloads[0]?.think).toBe(false);
    expect((payloads[0]?.options as Record<string, unknown>)?.num_ctx).toBe(bThink.numCtx);
    expect(payloads[0]?.keep_alive).toBe(bThink.keepAlive);
    expect((payloads[0]?.messages as Array<{ content: unknown }>)[0]?.content).toBe("sys");

    const bNoThink = computeDynamicLocalBudget(hw, 24000, baseMeta({ supportsThinking: false }));
    await postOllamaChatStream({
      base: "http://127.0.0.1:11434",
      model: "m:7b",
      messages: [{ role: "user", content: "hi" }],
      budget: bNoThink,
      fetchImpl: fakeFetch,
    });
    expect("think" in (payloads[1] ?? {})).toBe(false);
  });

  it("T4: discoverLocalModels excludes embedding-only models and includes LM Studio", async () => {
    const fakeFetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/api/tags")) {
        return new Response(
          JSON.stringify({
            models: [
              { name: "nomic-embed-text:latest" },
              { name: "custom-embedder:v1" },
              { name: "my-coder:27b" },
            ],
          }),
          { status: 200 },
        );
      }
      if (u.includes("/api/show")) {
        return new Response(
          JSON.stringify({ capabilities: u.includes("11434") ? ["completion", "tools"] : [] }),
          { status: 200 },
        );
      }
      if (u.includes(":1234/v1/models")) {
        return new Response(
          JSON.stringify({ data: [{ id: "devstral-small" }, { id: "bge-large-en" }] }),
          { status: 200 },
        );
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;
    expect(isEmbeddingOnlyModelName("nomic-embed-text:latest")).toBe(true);
    const models = await discoverLocalModels({ fetchImpl: fakeFetch });
    expect(models).toContain("ollama:my-coder:27b");
    expect(models).toContain("lmstudio:devstral-small");
    expect(models.some((m) => /nomic|bge/.test(m))).toBe(false);
  });

  it("T5: buildOllamaStrictTools tightens nested objects without breaking optional parameters", () => {
    const built = buildOllamaStrictTools(
      POOL_TOOLS.filter((t) => t.function.name === "edit_file"),
    ) as Array<{
      function: {
        strict?: boolean;
        parameters: {
          additionalProperties?: boolean;
          properties: { edits: { items: { additionalProperties?: boolean } } };
        };
      };
    }>;
    const fn = built[0]!.function;
    expect(fn.strict).toBeUndefined();
    expect(fn.parameters.additionalProperties).toBe(false);
    expect(fn.parameters.properties.edits.items.additionalProperties).toBe(false);
  });

  it("T6: parses Qwen3.5/Hermes XML, arrays in <tool_call>, fenced JSON, Mistral, and Llama tool calls", () => {
    const xml = parseTextToolCalls(
      "<tool_call><function=edit_file><parameter=path>src/a.ts</parameter><parameter=target>x = 1</parameter><parameter=replacement>x = 2</parameter></function></tool_call>",
    );
    expect(xml.calls).toHaveLength(1);
    expect(xml.calls[0]?.function.name).toBe("edit_file");
    expect(JSON.parse(xml.calls[0]!.function.arguments).path).toBe("src/a.ts");

    const arr = parseTextToolCalls(
      '<tool_call>[{"name":"read_file","parameters":{"path":"a.ts"}},{"name":"list_files","arguments":{}}]</tool_call>',
    );
    expect(arr.calls).toHaveLength(2);

    const fenced = parseTextToolCalls(
      '```json\n{"name":"propose_command","arguments":{"command":"node -v"}}\n```',
    );
    expect(fenced.calls[0]?.function.name).toBe("propose_command");

    const mistral = parseTextToolCalls(
      '[TOOL_CALLS] [{"name":"grep_search","arguments":{"query":"foo"}}]',
    );
    expect(mistral.calls[0]?.function.name).toBe("grep_search");

    const llama = parseTextToolCalls(
      '<|python_tag|>{"name":"read_file","parameters":{"path":"b.ts"}}',
    );
    expect(llama.calls[0]?.function.name).toBe("read_file");
    expect(hasMalformedTextToolCall("<function=edit_file>")).toBe(true);
  });

  it("T7: pure-TS JSON healer repairs single quotes, trailing commas, unescaped newlines, comments, and truncation", () => {
    const healed = healJsonText("{'path': 'a.ts', // note\n'target': 'line1\nline2',");
    expect(JSON.parse(healed)).toEqual({ path: "a.ts", target: "line1\nline2" });
    const repaired = repairToolCallArguments(
      '{"file_path":"x.ts","old_string":"a","new_string":"b","cmd":"echo ok",}',
    );
    expect(repaired.path).toBe("x.ts");
    expect(repaired.target).toBe("a");
    expect(repaired.replacement).toBe("b");
    expect(repaired.command).toBe("echo ok");
  });

  it("T8: evidence ledger uses repaired args and records atomic_edit + ast_rewrite", () => {
    const e1 = ledgerEntries(1, "edit_file", '{"file_path":"src/ok.ts",}', {
      result: "Edited src/ok.ts",
      failed: false,
    });
    expect(e1[0]).toMatchObject({ kind: "write", path: "src/ok.ts", ok: true });
    const e2 = ledgerEntries(2, "atomic_edit", '{"edits":[{"path":"a.ts"},{"path":"b.ts"}]}', {
      result: "ok",
      failed: false,
    });
    expect(e2.map((x) => x.path)).toEqual(["a.ts", "b.ts"]);
    const e3 = ledgerEntries(4, "ast_rewrite", '{"path":"c.ts"}', {
      result: "rewrote",
      failed: false,
    });
    expect(e3[0]?.path).toBe("c.ts");
  });

  it("T9: compact local prompt and tool scoping stay lean", () => {
    const p = buildCompactLocalSystemPrompt({ chatOnly: false, repoRoot: "/repo" });
    expect(p.length).toBeLessThan(1_200);
    expect(
      selectLocalTools(POOL_TOOLS, { prompt: "Fix bug in math.js" }).length,
    ).toBeLessThanOrEqual(8);
    expect(
      selectLocalTools(CHAT_ONLY_TOOLS, { prompt: "What is 2+2?", chatOnly: true }).length,
    ).toBeLessThanOrEqual(7);
  });

  it("T10: condenser preserves messages[0], messages[1], tool pairs, and handles short oversized runs", () => {
    const big = "x".repeat(10_000);
    const shortMsgs: CompactableMessage[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "ORIGINAL TASK" },
      { role: "assistant", tool_calls: [{ id: "1" }] },
      { role: "tool", tool_call_id: "1", content: big },
    ];
    expect(compactMessages(shortMsgs, 2_000, 8)).toBe(true);
    expect(shortMsgs[1]?.content).toBe("ORIGINAL TASK");

    const longMsgs: CompactableMessage[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "ORIGINAL TASK" },
      { role: "assistant", tool_calls: [{ id: "c1" }] },
      { role: "tool", tool_call_id: "c1", content: "old1" },
      { role: "assistant", tool_calls: [{ id: "c2" }] },
      { role: "tool", tool_call_id: "c2", content: "old2" },
      { role: "assistant", tool_calls: [{ id: "c3" }] },
      { role: "tool", tool_call_id: "c3", content: big },
    ];
    expect(safeTrimForOverflow(longMsgs, 3)).toBe(true);
    expect(longMsgs[0]?.content).toBe("sys");
    expect(longMsgs[1]?.content).toBe("ORIGINAL TASK");
    expect(longMsgs[2]?.role).not.toBe("tool");

    const br = new CondensationLoopBreaker(2);
    expect(br.record(10000, 9800, 5000).trip).toBe(false);
    expect(br.record(9800, 9700, 5000).trip).toBe(true);
  });

  it("T11: StuckDetector catches reordered args, normalized errors, monologue, ping-pong, and condensation loop", () => {
    const counts = new Map<string, number>();
    expect(repeatedFailure(counts, "edit_file", '{"a":1,"b":2}', true).stop).toBe(false);
    expect(repeatedFailure(counts, "edit_file", '{ "b": 2, "a": 1 }', true).stop).toBe(false);
    expect(repeatedFailure(counts, "edit_file", '{"b":2,"a":1}', true).stop).toBe(true);

    const sd = new StuckDetector();
    expect(sd.recordAction("read_file", '{"path":"a.ts"}', "ok", false).stuck).toBe(false);
    expect(sd.recordAction("grep_search", '{"query":"x"}', "none", false).stuck).toBe(false);
    expect(sd.recordAction("read_file", '{"path":"a.ts"}', "ok", false).stuck).toBe(false);
    expect(sd.recordAction("grep_search", '{"query":"x"}', "none", false).stuck).toBe(true);

    const sd2 = new StuckDetector();
    expect(sd2.recordMonologue(2).stuck).toBe(false);
    expect(sd2.recordMonologue(2).stuck).toBe(true);
    expect(sd2.recordCondensation(1000, 990, 500).stuck).toBe(false);
    expect(sd2.recordCondensation(990, 980, 500).stuck).toBe(true);
  });

  it("T12: enforceReadBeforeEdit rejects same basename in a different directory", () => {
    const reads = new Set(["packages/a/index.ts"]);
    expect(enforceReadBeforeEdit("packages/b/index.ts", reads)).toContain("read-before-edit");
    expect(enforceReadBeforeEdit("packages/a/index.ts", reads)).toBeNull();
  });

  it("T13: Hashline format anchors lines and rejects stale edits", () => {
    const src = "const a = 1;\nconst b = 2;\n";
    const readOut = formatHashlineRead("a.ts", src);
    const tag = /^\[a\.ts#([0-9A-F]{4})\]/.exec(readOut)?.[1] ?? "";
    expect(tag).toHaveLength(4);
    expect(
      applyHashlinePatch(src, "0000", [
        { kind: "put_range", start: 1, end: 1, lines: ["const a = 9;"] },
      ]).ok,
    ).toBe(false);
    const ok = applyHashlinePatch(src, tag, [
      { kind: "put_range", start: 2, end: 2, lines: ["const b = 42;"] },
    ]);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.next).toContain("const b = 42;");
  });

  it("T14: pickDistinctPlannerModel handles ollama: prefix & adversary labels deterministic fallback honestly", async () => {
    expect(
      pickDistinctPlannerModel("ollama:qwen3.5:27b", [
        "ollama:qwen3.5:27b",
        "venice/claude-sonnet-5.5",
      ]),
    ).toBe("venice/claude-sonnet-5.5");
    const adv = await runCrossModelAdversaryGate({
      packet: {
        checklist: [{ id: "R1", text: "Fix bug", status: "met" }],
        manifest: [{ path: "a.ts", added: 2, deleted: 1 }],
        stubHits: [],
        diffHunks: "+export const ok = true;",
        commandRuns: [{ command: "pnpm test", ok: true, tail: "pass" }],
        fencedWorkerClaim: fenceWorkerClaim("ok"),
        touchesFrontend: false,
      },
      authorModel: "ollama:qwen3.5:27b",
      round: 0,
      jevApiKey: "",
      poolModels: ["venice/gpt-5.4-mini"],
    });
    expect(adv.reviewerModel).toBe("deterministic-heuristic");
    expect(adv.costUsd).toBe(0);
  });

  it("T15: outOfTokens matches Ollama context-length wording & making_progress ignores 'edits' substring", () => {
    expect(
      outOfTokens(
        '{"error":"the prompt is longer than the context length currently available to the model"}',
      ),
    ).toBe(true);
    const prog = evaluateSystemOneDeterministic({
      state:
        "Step 6. Modified files so far: 2. Consecutive read-only steps: 0.\nRecent steps:\nedit_file: cart.mjs",
      questions: [
        {
          id: "making_progress",
          type: "noul",
          prompt:
            "Is the agent making concrete forward progress rather than spinning in repetitive reads or failing edits?",
        },
      ],
    });
    const ans = prog.answers.making_progress;
    expect(ans?.type === "noul" ? ans.probability : 0).toBeGreaterThanOrEqual(0.8);
  });

  it("T16: dynamic thinking policy enables think only for thinking-capable single-shot logic/no-tools turns", () => {
    const hw = {
      gpu: null,
      ramMb: 32768,
      cpuCores: 8,
      arch: "x64",
      unifiedMemory: false,
      freeDiskMb: null,
      probedAt: 0,
    };
    const bThink = computeDynamicLocalBudget(hw, 24000, baseMeta({ supportsThinking: true }));
    const bNoThink = computeDynamicLocalBudget(hw, 24000, baseMeta({ supportsThinking: false }));
    expect(
      shouldThinkForLocalTurn({
        budget: bThink,
        prompt: "Solve this logic puzzle",
        chatOnly: true,
        allFileToolsOmitted: true,
        step: 0,
      }),
    ).toBe(true);
    expect(
      shouldThinkForLocalTurn({
        budget: bThink,
        prompt: "Fix bug in a.ts",
        chatOnly: false,
        allFileToolsOmitted: false,
        step: 0,
      }),
    ).toBe(false);
    expect(
      shouldThinkForLocalTurn({
        budget: bThink,
        prompt: "Solve this logic puzzle",
        chatOnly: true,
        allFileToolsOmitted: true,
        step: 1,
      }),
    ).toBe(false);
    expect(
      shouldThinkForLocalTurn({
        budget: bNoThink,
        prompt: "Solve this logic puzzle",
        chatOnly: true,
        allFileToolsOmitted: true,
        step: 0,
      }),
    ).toBe(false);
  });

  it("T17: chat_only_zero_tool never nags pure writing/JSON/negative/noFileTools prompts", async () => {
    const stage = PRE_BODY_STAGES.find((s) => s.id === "chat_only_zero_tool")!;
    const makeCtx = (prompt: string, noFileTools = false) => ({
      prompt,
      ask: prompt,
      rawContent: "ok",
      replyContent: "ok",
      lastModel: "ollama:qwen3.5:27b",
      workRoot: "/tmp",
      step: 0,
      maxSteps: 8,
      depth: 0,
      chatOnly: true,
      turbo: true,
      goal: false,
      readOnly: false,
      noFileTools,
      skipCompletionCheck: false,
      steerPendingCount: 0,
      steps: [],
      modifiedPaths: new Set<string>(),
      otherRepoEdits: new Set<string>(),
      ranVerifyCmd: false,
      verifyBudget: 1,
      latestPlanSteps: [],
      turnCheckpoint: null,
      counters: createPipelineCounters(),
      runVerify: async () => ({ ran: false, ok: false, command: null, output: "" }),
      onNote: () => {},
    });
    expect((await stage.run(makeCtx("Output ONLY a valid JSON object"))).action).toBe("pass");
    expect((await stage.run(makeCtx("Write a tip list about saving money"))).action).toBe("pass");
    expect((await stage.run(makeCtx("Do not create any file."))).action).toBe("pass");
    expect((await stage.run(makeCtx("Save data to pr_data.csv", true))).action).toBe("pass");
    expect((await stage.run(makeCtx("Save data to pr_data.csv", false))).action).toBe("continue");
  });

  it("T18: strips PowerShell CLIXML progress noise and suppresses CLIXML/window in IrisJob", () => {
    const script = buildWindowsJobWrapperScript("node --version", 1024);
    expect(script).toContain("$ProgressPreference = 'SilentlyContinue'");
    expect(script).toContain("$psi.CreateNoWindow = $true");
    const noisy = '#< CLIXML\r\n<Objs Version="1.1.0.1"><Obj S="progress"></Obj></Objs>';
    expect(stripPowerShellClixml(noisy)).toBe("");
    const withErr =
      '#< CLIXML\r\n<Objs Version="1.1.0.1"><S S="Error">TS2322: bad type_x000D__x000A_</S></Objs>';
    expect(stripPowerShellClixml(withErr)).toBe("TS2322: bad type");
  });

  it("T19: checkClaims skips hypothetical/negated file offers while catching real false claims", () => {
    const offer =
      "I haven't changed anything. If you want it fixed, config.json needs to be set to 9000.";
    expect(checkClaims(offer, []).filter((v) => v.code === "file-not-changed")).toHaveLength(0);
    const fake = "I edited config.json to use port 9000.";
    expect(checkClaims(fake, []).filter((v) => v.code === "file-not-changed")).toHaveLength(1);
  });

  it("T20: chatOnly tool budget trims mutating schemas on plain Q&A and keeps them on edit intent", () => {
    expect(needsEditToolsForChat("Why is the sky blue?")).toBe(false);
    expect(needsEditToolsForChat("Do not create any file. Explain HTTPS.")).toBe(false);
    expect(needsEditToolsForChat("Save the table to pr_data.csv")).toBe(true);
    const qa = selectScopedTools(CHAT_ONLY_TOOLS, {
      prompt: "Explain how TCP handshakes work.",
      chatOnly: true,
    });
    expect(qa.map((t) => t.function.name)).not.toContain("write_file");
    expect(qa.map((t) => t.function.name)).toContain("web_search");
    const edit = selectScopedTools(CHAT_ONLY_TOOLS, {
      prompt: "Save this summary to report.md",
      chatOnly: true,
    });
    expect(edit.map((t) => t.function.name)).toContain("write_file");
  });

  it("T21: short history with an oversized newest read falls through to keepRecent=0 and caps read_file head+tail", () => {
    const msgs: CompactableMessage[] = [
      { role: "system", content: "s".repeat(2_000) },
      { role: "user", content: "Build all News Bot items and move completed ones." },
      { role: "assistant", tool_calls: [{ id: "1" }] },
      { role: "tool", tool_call_id: "1", content: "B".repeat(5_600) },
      { role: "assistant", tool_calls: [{ id: "2" }] },
      { role: "tool", tool_call_id: "2", content: "N".repeat(15_000) },
      { role: "assistant", tool_calls: [{ id: "3" }] },
      { role: "tool", tool_call_id: "3", content: "C".repeat(18_700) },
    ];
    const maxChars = 17_310;
    const before = messageChars(msgs);
    expect(compactMessages(msgs, maxChars, 8)).toBe(true);
    const after = messageChars(msgs);
    expect(after).toBeLessThanOrEqual(maxChars);
    const breaker = new CondensationLoopBreaker(2);
    expect(breaker.record(before, after, maxChars).trip).toBe(false);

    const lines = Array.from(
      { length: 120 },
      (_, i) => `${i + 1}|line-${i + 1}-${"x".repeat(160)}`,
    );
    const capped = capReadResultForLocal(
      `big.md\n120 lines, showing 1-120\n${lines.join("\n")}`,
      7_500,
    );
    expect(capped.length).toBeLessThan(8_000);
    expect(capped).toContain("1|line-1-");
    expect(capped).toContain("120|line-120-");
    expect(capped).toContain("Pass start=");

    // 16K local budget leaves enough headroom for real multi-file Markdown repos without thrashing.
    const b16 = computeDynamicLocalBudget(
      {
        gpu: { vendor: "nvidia", name: "GPU-24G", vramTotalMb: 24564, vramFreeMb: 4000 },
        ramMb: 65536,
        cpuCores: 16,
        arch: "x64",
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      },
      40000,
      baseMeta({
        loadedSizeBytes: 16_500_000_000,
        loadedVramBytes: 16_500_000_000,
        loadedContextLength: 16_384,
      }),
    );
    expect(b16.compactChars).toBeGreaterThanOrEqual(24_000);

    const jobPs = buildWindowsJobWrapperScript("echo ok", 2048);
    expect(jobPs).toContain("WorkingDirectory");
    expect(jobPs).toContain("StandardInput.Close()");
    expect(jobPs).toContain("$outTask.Wait(2000)");
  });

  it("T22: hybrid recurrent/GQA models keep 32K ctx when already resident with healthy free VRAM above spike reserve", () => {
    const b32 = computeDynamicLocalBudget(
      {
        gpu: { vendor: "nvidia", name: "RTX 4090", vramTotalMb: 24564, vramFreeMb: 3469 },
        ramMb: 65536,
        cpuCores: 16,
        arch: "x64",
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      },
      40000,
      baseMeta({
        parameterBillions: 27,
        loadedSizeBytes: 17_645_772_470,
        loadedVramBytes: 17_645_772_470,
        loadedContextLength: 32_768,
        fullAttentionRatio: 0.25,
        kvHeadRatio: 4 / 24,
      }),
      { OLLAMA_KV_CACHE_TYPE: "q8_0" },
    );
    expect(b32.mode).toBe("gpu");
    expect(b32.numCtx).toBe(32_768);
    expect(b32.compactChars).toBeGreaterThanOrEqual(50_000);
  });
});
