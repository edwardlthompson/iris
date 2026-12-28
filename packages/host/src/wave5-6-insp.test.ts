import { describe, expect, it, vi } from "vitest";
import { fetchMcpWithRetry } from "./connectors/mcp-retry.js";
import {
  appendChainedEvalLog,
  BFCL_ABSTENTION_FIXTURES,
  evalReliabilitySummary,
  parseSimpleEvalYaml,
  verifyEvalLogChain,
} from "./eval-suite.js";
import { MEDIA_WORKFLOW_TEMPLATES, tryLocalGenerativeAudio } from "./media-workflows.js";
import { OPENUI_V2_COMPONENT_NAMES, toAgUiEventEnvelope } from "./openui/extensions-v2.js";
import { exportOtlpHttp } from "./otel-trace.js";
import { parseMathSegments } from "./rich-math.js";
import { STT_MODEL_CATALOG } from "./stt-transcribe.js";
import { TTS_ENGINE_CATALOG } from "./tts-providers.js";
import { buildMessageActionPayload, formatToolCardSummary } from "./ui-card-models.js";
import { formatA11ySnapshot, htmlToCleanMarkdown } from "./web-extract.js";

describe("Wave 5 & 6 INSP parity (INSP-27..38)", () => {
  it("INSP-27..29: extends OpenUI v2 specs, AG-UI envelopes, offline math, and tool cards", () => {
    expect(OPENUI_V2_COMPONENT_NAMES).toEqual(
      expect.arrayContaining(["Card", "LineChart", "Metric"]),
    );
    expect(toAgUiEventEnvelope("RUN_STARTED", "r1", {}).protocol).toBe("ag-ui/1");
    expect(parseMathSegments("x = $a+b$ and $$c^2$$").map((s) => s.kind)).toEqual([
      "text",
      "inline",
      "text",
      "display",
    ]);
    expect(
      formatToolCardSummary({
        id: "t1",
        toolName: "read_file",
        state: "ok",
        label: "a.ts",
        elapsedMs: 12,
      }),
    ).toBe("✓ read_file: a.ts (12ms)");
    expect(buildMessageActionPayload("retry", "m1").type).toBe("bot_message_action");
  });

  it("INSP-31..35: extracts clean markdown, a11y tree, retries MCP OAuth, and lists STT/TTS/media", async () => {
    const md = htmlToCleanMarkdown(
      "<nav>menu</nav><h1>Title</h1><script>bad()</script><p>Hello <a href='https://x.test'>link</a></p>",
    );
    expect(md).toContain("# Title");
    expect(md).not.toContain("menu");
    expect(md).not.toContain("bad()");
    expect(
      formatA11ySnapshot({ role: "document", children: [{ role: "button", name: "Save" }] }),
    ).toContain('- button "Save"');
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const res = await fetchMcpWithRetry(
      "http://127.0.0.1/mcp",
      {},
      {
        fetchFn,
        refreshToken: async () => "fresh-tok",
      },
    );
    expect(res.status).toBe(200);
    expect(STT_MODEL_CATALOG.map((m) => m.engine)).toContain("faster-whisper");
    expect(TTS_ENGINE_CATALOG.map((m) => m.id)).toEqual(
      expect.arrayContaining(["kokoro", "piper", "chatterbox"]),
    );
    expect(MEDIA_WORKFLOW_TEMPLATES.map((t) => t.id)).toContain("wan2.2-t2v-14b");
    expect((await tryLocalGenerativeAudio("sfx", "chime", { endpoint: "" })).ok).toBe(false);
  });

  it("INSP-37 & INSP-38: verifies tamper-evident eval log chain, BFCL fixtures, YAML parser, and OTLP HTTP export", async () => {
    const c1 = appendChainedEvalLog([], { task: "t1", passed: true });
    const c2 = appendChainedEvalLog(c1, { task: "t2", passed: false });
    expect(verifyEvalLogChain(c2)).toBe(true);
    const tampered = [{ ...c2[0]!, payload: { task: "t1", passed: false } }, c2[1]!];
    expect(verifyEvalLogChain(tampered)).toBe(false);
    expect(BFCL_ABSTENTION_FIXTURES.every((f) => f.expectAbstain)).toBe(true);
    expect(parseSimpleEvalYaml('- id: s1\n  prompt: "hi"\n  contains: "hello"')).toEqual([
      { id: "s1", prompt: "hi", contains: "hello" },
    ]);
    expect(evalReliabilitySummary(3, 3, 3).passAllK).toBe(1);
    const otlpFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 200 }));
    expect(
      (await exportOtlpHttp("http://127.0.0.1:4318/v1/traces", [], { fetchFn: otlpFetch })).ok,
    ).toBe(true);
  });
});
