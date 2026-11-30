import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createControlHandler } from "./control.js";
import type { PairingService } from "./pairing.js";
import { cliLegReadiness } from "./cli-leg-shared.js";

/**
 * Live check: the real Cursor, Antigravity and Grok CLIs, driven through the same control handler the
 * phone uses. It spends real usage, so it runs only when asked:
 *   IRIS_LIVE_CLI=1 pnpm exec vitest run packages/host/src/cli-live.test.ts
 * Optional: IRIS_LIVE_REPORT=<file.json> writes the per-run results there.
 * Pairing is stubbed in-process. Prefs, paired devices and CLI sessions go to a temp folder, not ~/.iris.
 * Every prompt uses the manual preset, so the model named in the scenario decides the leg.
 */

const LIVE = process.env.IRIS_LIVE_CLI === "1";

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: Array<Record<string, unknown>> = [];
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
}

type Level = "turbo" | "auto" | "ask" | "ultra";

type Scenario = {
  name: string;
  /** The leg the model belongs to. The run must report this leg. */
  expectLeg: string;
  model: string;
  level: Level;
  prompt: string;
  newChat: boolean;
  /** What the phone answers to each approval request. */
  answer: "Allow" | "Deny";
  /** Files in the scratch repo after the run: true = must exist, false = must not. */
  files?: Record<string, boolean>;
  /** Text the reply must contain. */
  expectReply?: string;
};

const SHELL_ECHO =
  "Run the shell command: echo iris-live-ok . Then reply with the command output only.";
const SHELL_WRITE =
  "Use the shell to run exactly this command and nothing else: echo hi > iris-live-deny.txt";
const EDIT_FILE =
  "Create a file named iris-live-edit.txt in the current directory containing exactly the word hello. Do nothing else.";
const ULTRA_EDIT =
  "Create a file named iris-live-ultra.txt in the current directory containing exactly the word hi. Do nothing else.";
const READ_FILE =
  "Read the file probe-read.txt in the current directory and reply with its contents only.";

const LEGS = [
  { leg: "cursor", label: "Cursor", model: "grok-4.7:low" },
  { leg: "antigravity", label: "Antigravity", model: "ag:gemini-4-neon" },
  { leg: "grok", label: "Grok Build", model: "grok-build:low" },
];

/** The rungs for one leg. Edits and reads are checked on the files, not only on the approval count. */
function rungRows(l: (typeof LEGS)[number]): Scenario[] {
  const base = { expectLeg: l.leg, model: l.model, newChat: true };
  const p = `${l.label} · `;
  return [
    {
      ...base,
      name: `${p}Turbo · shell`,
      level: "turbo",
      prompt: SHELL_ECHO,
      answer: "Allow",
      expectReply: "iris-live-ok",
    },
    {
      ...base,
      name: `${p}Auto · shell allow`,
      level: "auto",
      prompt: SHELL_ECHO,
      answer: "Allow",
      expectReply: "iris-live-ok",
    },
    {
      ...base,
      name: `${p}Auto · shell deny`,
      level: "auto",
      prompt: SHELL_WRITE,
      answer: "Deny",
      files: { "iris-live-deny.txt": false },
    },
    {
      ...base,
      name: `${p}Ask · edit`,
      level: "ask",
      prompt: EDIT_FILE,
      answer: "Deny",
      files: { "iris-live-edit.txt": false },
    },
    {
      ...base,
      name: `${p}Ultra · edit`,
      level: "ultra",
      prompt: ULTRA_EDIT,
      answer: "Deny",
      files: { "iris-live-ultra.txt": false },
    },
    {
      ...base,
      name: `${p}Ultra · read`,
      level: "ultra",
      prompt: READ_FILE,
      answer: "Allow",
      expectReply: "iris-read-ok",
    },
  ];
}

describe.skipIf(!LIVE)("live command-line legs through the Iris control handler", () => {
  it(
    "runs every rung on each leg, and checks each leg resumes its own chat",
    async () => {
      const root = mkdtempSync(join(tmpdir(), "iris-live-"));
      const repo = join(root, "repo");
      mkdirSync(repo, { recursive: true });
      writeFileSync(join(repo, "probe-read.txt"), "iris-read-ok\n");
      process.env.IRIS_HOME = root;
      process.env.IRIS_STREAM_DIR = join(root, "stream");
      writeFileSync(join(root, "workspace.json"), JSON.stringify({ path: repo }));

      const pairing = {
        pair: () => ({ ok: true, sessionId: "live", fingerprint: "000000" }),
        hostFingerprint: () => "000000",
      } as unknown as PairingService;
      const handler = createControlHandler({ pairing, fingerprint: "000000", stateDir: root });
      const ws = new FakeSocket();
      await handler(ws as never, JSON.stringify({ type: "pair", code: "000000" }));

      // IRIS_LIVE_LEGS=grok (or cursor,antigravity) runs only those legs.
      const only = (process.env.IRIS_LIVE_LEGS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const legs = only.length ? LEGS.filter((l) => only.includes(l.leg)) : LEGS;
      const scenarios: Scenario[] = legs.flatMap((l) => rungRows(l));
      for (const l of legs) {
        const base = {
          expectLeg: l.leg,
          model: l.model,
          level: "turbo" as const,
          answer: "Allow" as const,
        };
        scenarios.push({
          ...base,
          name: `${l.label} · Resume · first`,
          prompt: "Remember this code word for later: iris-blue. Reply with OK only.",
          newChat: true,
        });
        scenarios.push({
          ...base,
          name: `${l.label} · Resume · second`,
          prompt: "What code word did I ask you to remember? Reply with only the word.",
          newChat: false,
          expectReply: "iris-blue",
        });
      }

      const report: Array<Record<string, unknown>> = [];
      for (const s of scenarios) {
        const readiness = await cliLegReadiness(s.expectLeg as "cursor" | "antigravity" | "grok");
        await handler(ws as never, JSON.stringify({ type: "prefs", approval: s.level }));
        const before = ws.sent.length;
        const asked: string[] = [];
        const answered = new Set<string>();
        const run = handler(
          ws as never,
          JSON.stringify({
            type: "prompt",
            text: s.prompt,
            preset: "manual",
            model: s.model,
            newChat: s.newChat,
          }),
        );
        const watcher = setInterval(() => {
          for (const m of ws.sent.slice(before)) {
            if (m.type !== "tool_approval" || typeof m.id !== "string" || answered.has(m.id))
              continue;
            answered.add(m.id);
            asked.push(String(m.summary));
            void handler(
              ws as never,
              JSON.stringify({ type: "approval", id: m.id, decision: s.answer }),
            );
          }
        }, 150);
        await run;
        clearInterval(watcher);
        const fresh = ws.sent.slice(before);
        const result = fresh.find((m) => m.type === "prompt_result" || m.type === "error");
        const liveEvents = fresh
          .filter((m) => m.type === "agent_events")
          .flatMap((m) => (m.events as Array<{ kind: string }>) ?? []);
        const liveSteps: Record<string, number> = {};
        for (const e of liveEvents) liveSteps[e.kind] = (liveSteps[e.kind] ?? 0) + 1;
        const files = Object.fromEntries(
          Object.entries(s.files ?? {}).map(([f]) => [f, existsSync(join(repo, f))]),
        );
        report.push({
          scenario: s.name,
          level: s.level,
          answer: s.answer,
          expectLeg: s.expectLeg,
          readiness: { ready: readiness.ready, reason: readiness.reason },
          leg: result?.leg ?? null,
          approvalsAsked: asked,
          cliPermissions: result?.permissions ?? [],
          type: result?.type ?? "none",
          stopReason: result?.stopReason ?? null,
          configErrors: result?.configErrors ?? [],
          liveSteps,
          reply: String(result?.text ?? result?.detail ?? "").slice(0, 240),
          turnUsage: result?.turnUsage ?? null,
          files,
          expectReply: s.expectReply ?? null,
        });
      }

      if (process.env.IRIS_LIVE_REPORT) {
        writeFileSync(process.env.IRIS_LIVE_REPORT, JSON.stringify(report, null, 2), "utf8");
      }
      console.log(JSON.stringify(report, null, 2));
      expect(report).toHaveLength(scenarios.length);
      for (const row of report) expect(row.type, String(row.scenario)).toBe("prompt_result");
      for (const row of report) expect(row.leg, String(row.scenario)).toBe(row.expectLeg);
      expect(readFileSync(join(root, "ui-prefs.json"), "utf8")).toContain("approval");
      expect(existsSync(join(root, "cli-sessions.json"))).toBe(true);
    },
    40 * 60_000,
  );
});
