import { CLI_CATALOG, type CliToolId } from "./cli-setup-catalog.js";
import { checkCliTools } from "./cli-setup.js";
import { productionProbe } from "./cli-setup-probe.js";
import {
  planInstallAll,
  runInstallSteps,
  type InstallDeps,
  type ProgressEvent,
} from "./cli-install.js";

/**
 * Connects the installer to the phones. One run at a time. Progress goes to every paired phone, and
 * the checklist is refreshed with a fresh check when the run ends.
 */
export function createCliInstaller(opts: { broadcast: (obj: unknown) => void; deps: InstallDeps }) {
  let running = false;

  /** Plans and runs the steps for the tools asked for. Returns false when a run is already going. */
  function installAll(ids: CliToolId[]): boolean {
    if (running) return false;
    running = true;
    void (async () => {
      try {
        const tools = await checkCliTools(productionProbe());
        const steps = planInstallAll(tools, ids, CLI_CATALOG);
        const results = await runInstallSteps(
          steps,
          opts.deps,
          (event: ProgressEvent) => opts.broadcast(event),
          CLI_CATALOG,
        );
        opts.broadcast({ type: "cli_install_result", tools: ids, results });
      } catch (err) {
        opts.broadcast({
          type: "cli_install_result",
          tools: ids,
          results: [],
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        running = false;
        const fresh = await checkCliTools(productionProbe());
        opts.broadcast({
          type: "cli_status_result",
          platform: process.platform,
          checkedAt: Date.now(),
          catalog: [...CLI_CATALOG],
          tools: fresh,
        });
      }
    })();
    return true;
  }

  return {
    installAll,
    /** Sign-in for one tool runs the same checks as the full run: install if missing, sign in, check. */
    signIn: (id: CliToolId) => installAll([id]),
  };
}
