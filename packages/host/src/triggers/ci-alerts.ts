/**
 * CI-finished alerts (GAP-09). The git poller emits one when the newest completed CI run on a watched branch changes.
 * The control layer listens and sends it to the paired phones. A plain emitter keeps the triggers from importing the
 * control layer.
 */
import { EventEmitter } from "node:events";

export type CiFinishedAlert = {
  repo: string;
  branch: string;
  runId: number;
  /** The CI result as gh reports it: success, failure, cancelled, and so on. */
  conclusion: string;
  title: string;
  url: string;
  at: number;
};

const bus = new EventEmitter();
bus.setMaxListeners(20);

export function emitCiFinished(alert: CiFinishedAlert): void {
  bus.emit("ci-finished", alert);
}

/** Subscribes to CI-finished alerts. Returns the function that removes the subscription. */
export function onCiFinished(listener: (alert: CiFinishedAlert) => void): () => void {
  bus.on("ci-finished", listener);
  return () => {
    bus.off("ci-finished", listener);
  };
}
