import type { ReleaseEvent } from "@iris/protocol";

/** Sends one event to one phone. False once that phone's socket is no longer open. */
export type PhoneSend = (event: ReleaseEvent) => boolean;

export interface ReleaseDeliveryOptions {
  /** How many undelivered events are kept. The oldest are dropped first. */
  cap: number;
  /** True while a turn runs in the event's repo. Its events wait until the repo is idle. */
  busy: (repoPath: string) => boolean;
}

/**
 * Release events waiting for a phone. An event goes to every open phone once its repo is idle, and leaves the queue
 * when at least one phone took it. Nothing is replayed after that.
 */
export function createReleaseDelivery(opts: ReleaseDeliveryOptions) {
  let queue: Array<{ event: ReleaseEvent; repoPath: string }> = [];
  const phones = new Map<unknown, PhoneSend>();

  function flush(): void {
    for (const entry of [...queue]) {
      if (opts.busy(entry.repoPath)) continue;
      let delivered = false;
      for (const [key, send] of phones) {
        if (send(entry.event)) delivered = true;
        else phones.delete(key);
      }
      if (delivered) queue = queue.filter((e) => e !== entry);
    }
  }

  return {
    add(event: ReleaseEvent, repoPath: string): void {
      queue.push({ event, repoPath });
      if (queue.length > opts.cap) queue = queue.slice(queue.length - opts.cap);
      flush();
    },
    attach(key: unknown, send: PhoneSend): void {
      phones.set(key, send);
      flush();
    },
    flush,
    pending(): number {
      return queue.length;
    },
  };
}
