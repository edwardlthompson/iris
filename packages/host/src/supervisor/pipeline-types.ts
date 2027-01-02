import type { GuardEntry } from "../pool-guard-evidence.js";
import type { AdversaryReceipt } from "./adversary-types.js";
import type { TurnCheckpoint } from "./checkpoint.js";
import type { RequirementItem } from "./requirements.js";

/**Mutable counters carried across loop iterations during a supervised turn.*/
export type PipelineTurnCounters = {
  dsmlRetries: number;
  patchRetry: boolean;
  verifyRounds: number;
  verifiedAtStep: number;
  continuationNudges: number;
  nudged: boolean;
  turboBailoutNudged: boolean;
  zeroToolNudged: boolean;
  buildPlanHallucinationNudged: boolean;
  buildPlanCheckoffNudges: number;
  lastBuildPlanOpenRows?: number;
  lastBuildPlanModifiedCount?: number;
  buildPlanStallCount?: number;
  claimNudged: boolean;
  deletionGuardNudged?: boolean;
  adversaryRounds?: number;
  adversarySpentUsd?: number;
};

export type VerifyOutcome = {
  ran: boolean;
  ok: boolean;
  command: string | null;
  output: string;
  screenshotPath?: string;
};

export type PlanStepItem = {
  title: string;
  status: string;
};

export type PreBodyStageContext = {
  prompt: string;
  ask: string;
  rawContent: string;
  replyContent: string;
  lastModel: string;
  workRoot: string;
  step: number;
  maxSteps: number;
  depth: number;
  chatOnly: boolean;
  turbo: boolean;
  goal: boolean;
  readOnly: boolean;
  noFileTools?: boolean | undefined;
  skipCompletionCheck: boolean;
  steerPendingCount: number;
  steps: readonly string[];
  modifiedPaths: ReadonlySet<string>;
  otherRepoEdits: ReadonlySet<string>;
  ranVerifyCmd: boolean;
  verifyBudget: number;
  latestPlanSteps: readonly PlanStepItem[];
  turnCheckpoint?: TurnCheckpoint | null | undefined;
  counters: PipelineTurnCounters;
  runVerify?: (() => Promise<VerifyOutcome>) | undefined;
  onAutoCommit?: (() => Promise<unknown>) | undefined;
  onNote?: ((text: string) => void) | undefined;
};

export type PostBodyStageContext = PreBodyStageContext & {
  replyBody: string;
  toolCallsAttempted: number;
  guardLedger: readonly GuardEntry[];
  checklist?: readonly RequirementItem[] | undefined;
  poolModels?: readonly string[] | undefined;
  screenshotPath?: string | undefined;
  onProofReceipt?: ((receipt: AdversaryReceipt) => void) | undefined;
  readBuildPlan?: (() => string | null) | undefined;
};

export type StageVerdict =
  | { action: "pass"; guardianNote?: string }
  | {
      action: "continue";
      stage: string;
      appendAssistant?: string;
      appendUser?: string;
      decrementStep?: boolean;
    }
  | { action: "throw"; stage: string; error: Error };

export type PreBodyStage = {
  id: string;
  run: (ctx: PreBodyStageContext) => Promise<StageVerdict> | StageVerdict;
};

export type PostBodyStage = {
  id: string;
  run: (ctx: PostBodyStageContext) => Promise<StageVerdict> | StageVerdict;
};
