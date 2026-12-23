import type {
  EngineHealth,
  EngineInfo,
  ImageEngine,
  ImageJob,
  ImageProgress,
  ImageResult,
  ImageRunInput,
} from "@iris/protocol";
import { ImageRefusal } from "./refusal.js";

export type FakeImageEngineOptions = {
  id: string;
  kind?: "local" | "cloud";
  failWith?: string;
  /** The model refused the prompt: its own filter said no. Thrown as an ImageRefusal, not as a technical failure. */
  refuseWith?: string;
  healthState?: EngineHealth;
  delayMs?: number;
  info?: Partial<EngineInfo>;
};

/** An in-memory engine for tests and for trying the tab with no real engine installed. */
export class FakeImageEngine implements ImageEngine {
  readonly id: string;
  readonly kind: "local" | "cloud";
  runs = 0;
  maxConcurrent = 0;
  /** The picture and mask the last run was given, so tests can check what reached the engine. */
  lastInput: ImageRunInput | undefined = undefined;
  /** The job the last run was given, so tests can check the op and strength that reached the engine. */
  lastJob: ImageJob | undefined = undefined;
  private active = 0;

  constructor(private readonly opts: FakeImageEngineOptions) {
    this.id = opts.id;
    this.kind = opts.kind ?? "local";
  }

  async describe(): Promise<EngineInfo> {
    return {
      id: this.id,
      kind: this.kind,
      models: ["fake-model"],
      ops: ["generate", "img2img", "inpaint", "upscale"],
      contentModes: this.kind === "local" ? ["safe", "unrestricted"] : ["safe"],
      dialect: "tags",
      sizes: [{ width: 1024, height: 1024 }],
      pricePerImageUsd: this.kind === "local" ? 0 : 0.04,
      userMarkedUnrestricted: false,
      ...this.opts.info,
    };
  }

  async health(): Promise<EngineHealth> {
    return this.opts.healthState ?? "healthy";
  }

  async run(
    job: ImageJob,
    onProgress: (p: ImageProgress) => void,
    signal: AbortSignal,
    input?: ImageRunInput,
  ): Promise<ImageResult> {
    this.runs += 1;
    this.lastInput = input;
    this.lastJob = job;
    this.active += 1;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.active);
    try {
      if (this.opts.delayMs) await new Promise((r) => setTimeout(r, this.opts.delayMs));
      if (signal.aborted) throw new Error("stopped");
      if (this.opts.failWith) throw new Error(this.opts.failWith);
      if (this.opts.refuseWith) throw new ImageRefusal(this.opts.refuseWith);
      onProgress({ step: 1, of: 2 });
      onProgress({ step: 2, of: 2 });
      const info = await this.describe();
      return {
        engineId: this.id,
        model: "fake-model",
        seed: job.seed ?? 0,
        width: job.width,
        height: job.height,
        steps: job.steps ?? 2,
        seconds: (this.opts.delayMs ?? 0) / 1000,
        costUsd: (info.pricePerImageUsd ?? 0) * job.count,
        sentPrompt: job.prompt,
        images: Array.from({ length: job.count }, (_, i) => ({
          id: `${this.id}-${i}`,
          bytes: new Uint8Array([137, 80, 78, 71]),
        })),
      };
    } finally {
      this.active -= 1;
    }
  }
}
