import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addDeployWatch,
  checkDeployUrl,
  confirmDeployRevert,
  DEPLOY_CHECK_MS,
  loadDeployWatches,
  nextDeployWatch,
  probeDeploy,
  removeDeployWatch,
  saveDeployWatches,
  tickDeployWatches,
  type DeployProposal,
  type DeployWatch,
  type Probe,
} from "./deploy-watch.js";

const base: DeployWatch = {
  id: "w1",
  url: "https://app.example.test/health",
  repo: undefined,
  deployedSha: "abc1234def5678",
  failuresToRegress: 3,
  status: "watching",
  failures: 0,
  createdAt: 0,
};

const bad: Probe = { ok: false, note: "HTTP 503" };
const good: Probe = { ok: true, note: "HTTP 200" };

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-watch-"));
  file = join(dir, "deploy-watches.json");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("checkDeployUrl", () => {
  it("allows https, and http only for localhost", () => {
    expect(checkDeployUrl("https://app.example.test/")).toBeNull();
    expect(checkDeployUrl("http://localhost:8080/health")).toBeNull();
    expect(checkDeployUrl("http://127.0.0.1/")).toBeNull();
    expect(checkDeployUrl("http://app.example.test/")).toMatch(/https/);
    expect(checkDeployUrl("javascript:alert(1)")).toMatch(/https/);
    expect(checkDeployUrl("not a url")).toMatch(/full URL/);
  });
});

describe("nextDeployWatch", () => {
  it("regresses after the run of failed checks, and proposes a revert once", () => {
    let w = base;
    const proposals: DeployProposal[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const out = nextDeployWatch(w, bad, i * DEPLOY_CHECK_MS);
      w = out.watch;
      if (out.proposal) proposals.push(out.proposal);
    }
    expect(w).toMatchObject({ status: "regressed", failures: 5 });
    expect(proposals).toHaveLength(1);
    // The base watch has no repo, so the text names the commit and nothing more about where.
    expect(proposals[0]?.text).toContain(
      "Revert commit abc1234def56? Nothing is reverted until you confirm.",
    );
  });

  it("a run shorter than the threshold does not regress, and a good check resets it", () => {
    let w = base;
    w = nextDeployWatch(w, bad, 1).watch;
    w = nextDeployWatch(w, bad, 2).watch;
    w = nextDeployWatch(w, good, 3).watch;
    expect(w).toMatchObject({ status: "watching", failures: 0 });
  });

  it("a regressed site that recovers goes back to watching", () => {
    let w: DeployWatch = { ...base, status: "regressed", failures: 4 };
    w = nextDeployWatch(w, good, 9).watch;
    expect(w.status).toBe("watching");
  });

  it("a reverted watch is never probed into a new state", () => {
    const w: DeployWatch = { ...base, status: "reverted" };
    expect(nextDeployWatch(w, bad, 9).watch).toBe(w);
  });
});

describe("probeDeploy", () => {
  it("passes 2xx and 3xx, and fails 4xx, 5xx, timeouts and network errors", async () => {
    expect(
      await probeDeploy(
        "https://x.test",
        (async () => new Response("ok", { status: 200 })) as typeof fetch,
      ),
    ).toEqual({
      ok: true,
      note: "HTTP 200",
    });
    expect(
      (
        await probeDeploy(
          "https://x.test",
          (async () => new Response("", { status: 302 })) as typeof fetch,
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await probeDeploy(
          "https://x.test",
          (async () => new Response("", { status: 503 })) as typeof fetch,
        )
      ).ok,
    ).toBe(false);
    const netDown = await probeDeploy("https://x.test", (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch);
    expect(netDown).toEqual({ ok: false, note: "fetch failed" });
  });

  it("reports a timeout as a timeout", async () => {
    const slow = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
        );
      })) as unknown as typeof fetch;
    expect(await probeDeploy("https://x.test", slow, 5)).toEqual({ ok: false, note: "timed out" });
  });
});

describe("tickDeployWatches", () => {
  it("probes a due watch, saves the result, and proposes once when it regresses", async () => {
    addDeployWatch(
      file,
      { url: "https://app.example.test/health", deployedSha: "abc1234" },
      0,
      () => "w1",
    );
    const proposals: DeployProposal[] = [];
    const probe = vi.fn(async () => bad);
    for (let i = 0; i < 4; i += 1) {
      await tickDeployWatches(file, i * DEPLOY_CHECK_MS, {
        probe,
        onProposal: (p) => proposals.push(p),
      });
    }
    expect(probe).toHaveBeenCalledTimes(4);
    expect(loadDeployWatches(file)[0]?.status).toBe("regressed");
    expect(proposals).toHaveLength(1);
  });

  it("does not probe a watch again inside the check interval", async () => {
    addDeployWatch(file, { url: "https://app.example.test/" }, 0, () => "w1");
    const probe = vi.fn(async () => good);
    await tickDeployWatches(file, 0, { probe, onProposal: () => undefined });
    await tickDeployWatches(file, DEPLOY_CHECK_MS - 1, { probe, onProposal: () => undefined });
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("keeps a watch added during the probes, and keeps a revert made during them", async () => {
    addDeployWatch(file, { url: "https://app.example.test/" }, 0, () => "w1");
    const probe = vi.fn(async () => {
      addDeployWatch(file, { url: "https://other.example.test/" }, 1, () => "w2");
      saveDeployWatches(
        file,
        loadDeployWatches(file).map((w) => (w.id === "w1" ? { ...w, status: "reverted" } : w)),
      );
      return good;
    });
    await tickDeployWatches(file, 0, { probe, onProposal: () => undefined });
    const ids = loadDeployWatches(file).map((w) => [w.id, w.status]);
    expect(ids).toEqual([
      ["w1", "reverted"],
      ["w2", "watching"],
    ]);
  });

  it("leaves a corrupt file alone rather than overwriting it", async () => {
    writeFileSync(file, "{ broken", "utf8");
    const probe = vi.fn(async () => good);
    await tickDeployWatches(file, 0, { probe, onProposal: () => undefined });
    expect(probe).not.toHaveBeenCalled();
    expect(readFileSync(file, "utf8")).toBe("{ broken");
  });
});

describe("addDeployWatch and removeDeployWatch", () => {
  it("refuses a bad URL, a relative repo, a bad commit, and a silly threshold", () => {
    expect(addDeployWatch(file, { url: "http://public.test" }, 0).error).toMatch(/https/);
    expect(addDeployWatch(file, { url: "https://x.test", repo: "relative" }, 0).error).toMatch(
      /absolute/,
    );
    expect(addDeployWatch(file, { url: "https://x.test", deployedSha: "zz!" }, 0).error).toMatch(
      /hex/,
    );
    expect(addDeployWatch(file, { url: "https://x.test", failuresToRegress: 1 }, 0).error).toMatch(
      /2 to 10/,
    );
  });

  it("saves a valid watch, and removes it by id", () => {
    const made = addDeployWatch(
      file,
      { url: "https://x.test", failuresToRegress: 2 },
      5,
      () => "w9",
    );
    expect(made.watch).toMatchObject({
      id: "w9",
      status: "watching",
      failuresToRegress: 2,
      createdAt: 5,
    });
    expect(removeDeployWatch(file, "w9")).toBe(true);
    expect(removeDeployWatch(file, "w9")).toBe(false);
    expect(loadDeployWatches(file)).toEqual([]);
  });
});

describe("confirmDeployRevert", () => {
  function regressed(extra: Partial<DeployWatch> = {}): void {
    saveDeployWatches(file, [
      {
        ...base,
        repo: join(dir, "repo"),
        status: "regressed",
        failures: 3,
        ...extra,
      },
    ]);
  }

  it("runs git revert on the deployed commit only after the owner's confirm, and marks it reverted", async () => {
    regressed();
    const run = vi.fn(async () => "[main 1a2b3c] Revert\n");
    const res = await confirmDeployRevert(file, "w1", 50, run);
    expect(run).toHaveBeenCalledWith(join(dir, "repo"), ["revert", "--no-edit", "abc1234def5678"]);
    expect(res).toEqual({ ok: true, text: "[main 1a2b3c] Revert" });
    expect(loadDeployWatches(file)[0]?.status).toBe("reverted");
  });

  it("refuses a watch that has not regressed, and never runs git for it", async () => {
    regressed({ status: "watching" });
    const run = vi.fn(async () => "");
    const res = await confirmDeployRevert(file, "w1", 50, run);
    expect(res).toEqual({ ok: false, error: "Only a regressed watch can be reverted." });
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a watch with no repo or no commit", async () => {
    regressed({ repo: undefined });
    expect(
      await confirmDeployRevert(
        file,
        "w1",
        1,
        vi.fn(async () => ""),
      ),
    ).toMatchObject({ ok: false });
    regressed({ deployedSha: undefined });
    expect(
      await confirmDeployRevert(
        file,
        "w1",
        1,
        vi.fn(async () => ""),
      ),
    ).toMatchObject({ ok: false });
  });

  it("leaves the watch regressed when git fails, so the owner can try again", async () => {
    regressed();
    const res = await confirmDeployRevert(file, "w1", 50, async () => {
      throw new Error("CONFLICT (content)");
    });
    expect(res).toEqual({ ok: false, error: "CONFLICT (content)" });
    expect(loadDeployWatches(file)[0]?.status).toBe("regressed");
  });
});
