import { randomUUID } from "node:crypto";
import {
  evaluateSystemOneDeterministic,
  type PoolDecisionEvaluator,
} from "./systemone-fallback.js";
import {
  parseSystemOneAnswers,
  resolveJevModel,
  validateSystemOneBatch,
} from "./systemone-parse.js";
import {
  loadJevCapabilities,
  readJevApiKey,
  type JevTelemetry,
  type SystemOneRequest,
  type SystemOneResponse,
} from "./systemone-types.js";

export * from "./systemone-types.js";
export {
  evaluateSystemOneDeterministic,
  type PoolDecisionEvaluator,
} from "./systemone-fallback.js";

let latestTelemetry: JevTelemetry | null = null;

export function getLatestJevTelemetry(): JevTelemetry | null {
  return latestTelemetry;
}

export function resetJevTelemetryForTest(): void {
  latestTelemetry = null;
}

export class SystemOneClient {
  private readonly apiKey: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly poolEvaluator: PoolDecisionEvaluator | undefined;
  private readonly timeoutMs: number;

  constructor(
    opts: {
      apiKey?: string | null | undefined;
      fetchImpl?: typeof fetch | undefined;
      poolEvaluator?: PoolDecisionEvaluator | undefined;
      timeoutMs?: number | undefined;
    } = {},
  ) {
    this.apiKey = opts.apiKey !== undefined ? opts.apiKey : readJevApiKey();
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.poolEvaluator = opts.poolEvaluator;
    this.timeoutMs = opts.timeoutMs ?? 4_500;
  }

  async evaluate(req: SystemOneRequest): Promise<SystemOneResponse> {
    validateSystemOneBatch(req.questions);
    const startedAt = Date.now();
    const caps = loadJevCapabilities();
    if (this.apiKey) {
      const targetModel = resolveJevModel(req.model);
      const attempt = async (model: string, keySuffix = ""): Promise<Response> =>
        this.fetchImpl(caps.endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${this.apiKey}`,
            "Idempotency-Key": `${req.idempotencyKey ?? randomUUID()}${keySuffix}`,
          },
          body: JSON.stringify({
            model,
            state: req.state,
            ...(req.imageBase64 ? { image: req.imageBase64 } : {}),
            questions: req.questions,
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });

      try {
        let usedModel = targetModel;
        let res = await attempt(usedModel);
        if (res.status === 402 && usedModel !== caps.freeDefaultModel) {
          usedModel = caps.freeDefaultModel;
          res = await attempt(usedModel, ":free");
        }
        if (res.ok) {
          const remHeader = res.headers.get("X-Tokens-Remaining");
          const limHeader = res.headers.get("X-Tokens-Limit");
          const pinned = res.headers.get("x-jev-model-pinned");
          const tokensRemaining =
            remHeader !== null && Number.isFinite(Number(remHeader)) ? Number(remHeader) : null;
          const tokensLimit =
            limHeader !== null && Number.isFinite(Number(limHeader)) ? Number(limHeader) : 100_000;
          latestTelemetry = {
            tokensRemaining,
            tokensLimit,
            pinnedModel: pinned,
            updatedAt: Date.now(),
          };
          const body = (await res.json()) as Record<string, unknown>;
          const meta = caps.models.find((m) => m.id === (pinned || usedModel));
          const estInputTokens = Math.ceil(req.state.length / 3.5);
          const costUsd = ((meta?.inputUsdPer1M ?? 0) * estInputTokens) / 1_000_000;
          return {
            source: "jev",
            model: pinned || usedModel,
            answers: parseSystemOneAnswers(body, req.questions),
            latencyMs: Date.now() - startedAt,
            costUsd,
            pinnedModel: pinned,
            tokensRemaining,
          };
        }
      } catch {
        /* network/timeout -> fall through to FOSS pool or deterministic evaluator */
      }
    }

    if (this.poolEvaluator) {
      try {
        const poolOut = await this.poolEvaluator({ state: req.state, questions: req.questions });
        if (poolOut) {
          const parsed = JSON.parse(poolOut.rawJson) as Record<string, unknown>;
          return {
            source: "pool",
            model: poolOut.model,
            answers: parseSystemOneAnswers(parsed, req.questions),
            latencyMs: Date.now() - startedAt,
            costUsd: poolOut.costUsd ?? 0,
          };
        }
      } catch {
        /* fall through to deterministic */
      }
    }

    return evaluateSystemOneDeterministic(req, startedAt);
  }
}
