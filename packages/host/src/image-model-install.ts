import {
  installImageModel,
  planModelInstall,
  type ImageModelFile,
  type InstallOptions,
  type InstallPlan,
  type InstallResult,
} from "./image-install.js";
import { FREE_IMAGE_MODELS } from "./image-models.js";

/** A catalogue model as the phone shows it. The full folder path stays on the host. */
export type ModelRow = {
  id: string;
  label: string;
  fileName: string;
  bytes: number;
  license: string;
  aaElo?: number;
  score?: number;
  minVramMb?: number;
  notes?: string;
  artStyle?: string;
  sampleImage?: string;
  censored?: boolean;
  state: InstallPlan["state"];
  haveBytes: number;
  needBytes: number;
  freeBytes: number | null;
  canInstall: boolean;
  reason: string | null;
};

export type ActiveInstall = { id: string; done: number; total: number };

export type InstallEvent =
  | { type: "image_install_progress"; id: string; done: number; total: number }
  | { type: "image_install_done"; id: string; status: InstallResult["status"]; path: string }
  | { type: "image_install_error"; id: string; reason: string };

export type ModelInstallDeps = {
  catalogue?: readonly ImageModelFile[];
  plan?: (model: ImageModelFile, folder: string) => Promise<InstallPlan>;
  install?: (model: ImageModelFile, folder: string, opts: InstallOptions) => Promise<InstallResult>;
  now?: () => number;
  /** The least time between progress events, so a fast link does not flood the phone. */
  progressEveryMs?: number;
};

type Active = ActiveInstall & { stop: AbortController; last: number };

/**
 * Lists the catalogue with each file's state, and runs one download at a time into a folder. Progress and the outcome
 * go to the caller through `emit`. Nothing here talks to the phone.
 */
export function createModelInstaller(deps: ModelInstallDeps = {}) {
  const catalogue = deps.catalogue ?? FREE_IMAGE_MODELS;
  const plan = deps.plan ?? ((m: ImageModelFile, folder: string) => planModelInstall(m, folder));
  const install =
    deps.install ??
    ((m: ImageModelFile, folder: string, opts: InstallOptions) =>
      installImageModel(m, folder, opts));
  const now = deps.now ?? Date.now;
  const every = deps.progressEveryMs ?? 500;
  let active: Active | null = null;

  /** A closed socket must not stop the download, so a failed send is ignored. */
  const tell = (emit: (e: InstallEvent) => void, event: InstallEvent): void => {
    try {
      emit(event);
    } catch {
      // The phone went away. It asks for the list again and sees the download's state there.
    }
  };

  async function run(
    current: Active,
    model: ImageModelFile,
    folder: string,
    emit: (e: InstallEvent) => void,
  ): Promise<void> {
    try {
      const result = await install(model, folder, {
        signal: current.stop.signal,
        onProgress: ({ done, total }) => {
          current.done = done;
          current.total = total;
          const at = now();
          if (done >= total || at - current.last >= every) {
            current.last = at;
            tell(emit, { type: "image_install_progress", id: current.id, done, total });
          }
        },
      });
      tell(emit, {
        type: "image_install_done",
        id: current.id,
        status: result.status,
        path: result.path,
      });
    } catch (err) {
      const reason = current.stop.signal.aborted
        ? "Download stopped. Start it again to resume."
        : err instanceof Error
          ? err.message
          : String(err);
      tell(emit, { type: "image_install_error", id: current.id, reason });
    } finally {
      if (active === current) active = null;
    }
  }

  return {
    async states(folder: string | null): Promise<ModelRow[]> {
      const rows: ModelRow[] = [];
      for (const m of catalogue) {
        const base = {
          id: m.id,
          label: m.label,
          fileName: m.fileName,
          bytes: m.bytes,
          license: m.license,
          ...(m.aaElo !== undefined ? { aaElo: m.aaElo } : {}),
          ...(m.score !== undefined ? { score: m.score } : {}),
          ...(m.minVramMb !== undefined ? { minVramMb: m.minVramMb } : {}),
          ...(m.notes ? { notes: m.notes } : {}),
          ...(m.artStyle ? { artStyle: m.artStyle } : {}),
          ...(m.sampleImage ? { sampleImage: m.sampleImage } : {}),
          censored: m.censored === true,
        };
        if (!folder) {
          rows.push({
            ...base,
            state: "missing",
            haveBytes: 0,
            needBytes: m.bytes,
            freeBytes: null,
            canInstall: false,
            reason: "Set the ComfyUI models folder first.",
          });
          continue;
        }
        const p = await plan(m, folder);
        rows.push({
          ...base,
          state: p.state,
          haveBytes: p.haveBytes,
          needBytes: p.needBytes,
          freeBytes: p.freeBytes,
          canInstall: p.canInstall,
          reason: p.reason,
        });
      }
      return rows;
    },

    active(): ActiveInstall | null {
      return active ? { id: active.id, done: active.done, total: active.total } : null;
    },

    /** Starts a download in the background and returns at once. Progress and the outcome arrive through `emit`. */
    async start(
      id: string,
      folder: string | null,
      emit: (e: InstallEvent) => void,
    ): Promise<{ ok: true } | { ok: false; reason: string }> {
      const model = catalogue.find((m) => m.id === id);
      if (!model) return { ok: false, reason: "That model is not in the catalogue." };
      if (active) {
        return {
          ok: false,
          reason: `${active.id} is already downloading. Wait for it to finish, or stop it.`,
        };
      }
      if (!folder) return { ok: false, reason: "Set the ComfyUI models folder first." };
      // Claimed before the first await, so a second request cannot start a second download.
      const current: Active = {
        id,
        done: 0,
        total: model.bytes,
        stop: new AbortController(),
        last: 0,
      };
      active = current;
      let planned: InstallPlan;
      try {
        planned = await plan(model, folder);
      } catch (err) {
        active = null;
        return { ok: false, reason: err instanceof Error ? err.message : String(err) };
      }
      // An installed file is still checked against its published hash, so it may start.
      if (!planned.canInstall && planned.state !== "installed") {
        active = null;
        return { ok: false, reason: planned.reason ?? "This model cannot be installed here." };
      }
      current.done = planned.haveBytes;
      void run(current, model, folder, emit);
      return { ok: true };
    },

    /** Stops the running download. Its partial file is kept, so the next start resumes it. */
    stop(): boolean {
      if (!active) return false;
      active.stop.abort();
      return true;
    },
  };
}
