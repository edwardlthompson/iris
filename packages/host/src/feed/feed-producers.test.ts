import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFeedEvents, resetFeedMemoryState } from "./feed-log.js";
import {
  emitProducerEvent,
  FEED_KIND_META,
  sanitizeFeedSummary,
  type FeedProducerKind,
} from "./feed-producers.js";

describe("feed-producers kind table & sanitization (S87-11)", () => {
  let dir = "";

  beforeEach(() => {
    resetFeedMemoryState();
    dir = mkdtempSync(join(tmpdir(), "iris-feed-prod-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("emits every kind with expected actorKind, interrupt level, and no tool body in summary", () => {
    const kinds = Object.keys(FEED_KIND_META) as FeedProducerKind[];
    for (const kind of kinds) {
      const ev = emitProducerEvent(kind, {
        actor: `actor_${kind}`,
        repo: kind.startsWith("code.") ? "Iris" : null,
        summary: "Done ```json\n{\"secret\":\"tool-body\"}\n``` <tool_result>raw output</tool_result>",
        dir,
      });
      expect(ev?.kind).toBe(kind);
      expect(ev?.actor).toBe(`actor_${kind}`);
      expect(ev?.actorKind).toBe(FEED_KIND_META[kind].actorKind);
      expect(ev?.interrupt).toBe(FEED_KIND_META[kind].interrupt);
      expect(ev?.summary).not.toContain("tool-body");
      expect(ev?.summary).not.toContain("raw output");
    }
    expect(readFeedEvents(dir)).toHaveLength(kinds.length);
  });

  it("caps long summaries cleanly at 180 chars", () => {
    const out = sanitizeFeedSummary("x".repeat(300));
    expect(out.length).toBe(180);
  });
});
