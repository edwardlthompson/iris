import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import rawSnapshot from "./jev-capabilities.json" with { type: "json" };

export type SystemOneQuestion =
  | {
      id: string;
      type: "choice";
      prompt: string;
      choices: readonly string[];
    }
  | {
      id: string;
      type: "score";
      prompt: string;
      rubric?: readonly string[];
    }
  | {
      id: string;
      type: "noul";
      prompt: string;
    }
  | {
      id: string;
      type: "box";
      prompt: string;
      /** ID of the paired `noul` presence question in the same batch (`noul < 0.70` zeroes out bounds). */
      pairedNoulId: string;
    };

export type SystemOneAnswer =
  | {
      id: string;
      type: "choice";
      value: string;
      confidence: number;
      probabilities?: Record<string, number>;
    }
  | {
      id: string;
      type: "score";
      /** Continuous calibrated score normalized onto 0..100. */
      value: number;
      confidence: number;
    }
  | {
      id: string;
      type: "noul";
      /** Calibrated probability in [0, 1] that the predicate holds. */
      probability: number;
      value: boolean;
    }
  | {
      id: string;
      type: "box";
      present: boolean;
      bounds: [number, number, number, number] | null;
    };

export type SystemOneRequest = {
  state: string;
  imageBase64?: string | undefined;
  questions: readonly SystemOneQuestion[];
  model?: string | undefined;
  idempotencyKey?: string | undefined;
};

export type SystemOneResponse = {
  source: "jev" | "pool" | "deterministic";
  model: string;
  answers: Record<string, SystemOneAnswer>;
  latencyMs: number;
  costUsd: number;
  pinnedModel?: string | null;
  tokensRemaining?: number | null;
};

export type JevTelemetry = {
  tokensRemaining: number | null;
  tokensLimit: number | null;
  pinnedModel: string | null;
  updatedAt: number;
};

export type JevCapabilities = typeof rawSnapshot;

export function loadJevCapabilities(): JevCapabilities {
  return rawSnapshot;
}

export function readJevApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const fromEnv = env.JEVMODEL_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const home = env.IRIS_HOME?.trim() || join(homedir(), ".iris");
    const file = join(home, "jev-key");
    if (!existsSync(file)) return null;
    const text = readFileSync(file, "utf8").trim();
    return text || null;
  } catch {
    return null;
  }
}
