export type BenchLeg = "local" | "venice" | "claude";

export type BenchPackId =
  | "ifeval"
  | "zebralogic"
  | "cruxeval"
  | "logic"
  | "bfcl"
  | "tau"
  | "coding"
  | "aider"
  | "livecode"
  | "swebench"
  | "terminal"
  | "security"
  | "longctx"
  | "polyglot"
  | "mcp"
  | "jsonschema";

export const ALL_PACK_IDS: readonly BenchPackId[] = [
  "ifeval",
  "zebralogic",
  "cruxeval",
  "logic",
  "bfcl",
  "tau",
  "coding",
  "aider",
  "livecode",
  "swebench",
  "terminal",
  "security",
  "longctx",
  "polyglot",
  "mcp",
  "jsonschema",
];

export interface BenchCheckResult {
  ok: boolean;
  steps: number;
  detail: string;
  stopReason?: string | undefined;
  costUsd?: number | undefined;
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  stepLog?: string[] | undefined;
}

export interface BenchTask {
  id: string;
  pack: BenchPackId;
  name: string;
  source: string;
  quick?: boolean | undefined;
  run: (model: string, opts: { timeoutMs?: number | undefined }) => Promise<BenchCheckResult>;
}

export interface BenchPack {
  id: BenchPackId;
  label: string;
  sourceRepo: string;
  tasks: readonly BenchTask[];
}

export interface BenchTaskResult {
  id: string;
  pack: BenchPackId;
  name: string;
  leg: BenchLeg;
  model: string;
  ok: boolean;
  ms: number;
  steps: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  stopReason: string;
  detail: string;
}

export interface BenchLegSummary {
  leg: BenchLeg;
  model: string;
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  totalMs: number;
  totalCostUsd: number;
  byPack: Record<string, { passed: number; total: number }>;
}

export interface BenchReport {
  startedAt: string;
  finishedAt: string;
  packs: BenchPackId[];
  quick: boolean;
  legs: BenchLegSummary[];
  results: BenchTaskResult[];
}

export interface BenchRunOptions {
  legs: readonly BenchLeg[];
  packs?: readonly BenchPackId[] | undefined;
  quick?: boolean | undefined;
  limitPerPack?: number | undefined;
  localModel?: string | undefined;
  veniceModel?: string | undefined;
  timeoutMs?: number | undefined;
  onProgress?: ((res: BenchTaskResult, index: number, total: number) => void) | undefined;
  saveReport?: boolean | undefined;
}
