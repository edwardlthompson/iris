import { describe, expect, it } from "vitest";
import { forgetProbeReadings, snapshotLegs } from "./legs.js";

// The Antigravity CLI's readiness, as the host reads it when the CLI is installed and signed in.
const ANTIGRAVITY_READY = {
  ready: true,
  authLost: false,
  tool: { id: "antigravity", installed: true, path: "C:/agy/agy.exe", version: "1.5.30" },
} as const;
const NOT_READY = { ready: false, authLost: false, tool: null } as const;

// Stubs for the probes this test is not about, so a snapshot starts no real process.
const quiet = {
  probeCodex: async () => ({
    installed: false,
    version: null,
    provider: null,
    defaultModel: "GPT-6.3 Astra",
  }),
  probeMuse: async () => ({
    installed: false,
    version: null,
    authenticated: false,
    defaultModel: "Muse Spark 1.3",
  }),
  readActions: async () => null,
  probeGithub: async () => ({ authenticated: false, authLost: false, ghInstalled: false }),
  probeOllama: async () => [],
};

/** A readCli stub that answers for Antigravity only; the other CLIs are not installed. */
function readCliFor(antigravity: () => unknown) {
  return async (leg: string) => (leg === "antigravity" ? antigravity() : NOT_READY);
}

const antigravityLeg = (snap: Awaited<ReturnType<typeof snapshotLegs>>) =>
  snap.legs.find((l) => l.id === "antigravity");
const geminiNeon = (snap: Awaited<ReturnType<typeof snapshotLegs>>) =>
  snap.models.find((m) => m.id === "ag:gemini-4-neon");

describe("Antigravity's Gemini rows follow the CLI's readiness, not one slow probe", () => {
  it("shows Antigravity unfunded when its CLI reads as not ready", async () => {
    const snap = await snapshotLegs({
      ...quiet,
      probeTimeoutMs: 300,
      readCli: readCliFor(() => NOT_READY) as never,
    });
    expect(antigravityLeg(snap)?.connected).toBe(false);
    expect(geminiNeon(snap)?.remainingPct).toBe(0);
  });

  it("shows Antigravity funded when its CLI reads as ready", async () => {
    const snap = await snapshotLegs({
      ...quiet,
      probeTimeoutMs: 300,
      readCli: readCliFor(() => ANTIGRAVITY_READY) as never,
    });
    expect(antigravityLeg(snap)?.connected).toBe(true);
    // Funded means some quota is left (remainingPct > 0). The exact level comes from the live usage meter, so it is not pinned here.
    expect(geminiNeon(snap)?.remainingPct).toBeGreaterThan(0);
  });

  it("keeps Antigravity funded when a later readiness probe times out", async () => {
    await snapshotLegs({
      ...quiet,
      probeTimeoutMs: 300,
      readCli: readCliFor(() => ANTIGRAVITY_READY) as never,
    });
    const snap = await snapshotLegs({
      ...quiet,
      probeTimeoutMs: 300,
      readCli: readCliFor(() => new Promise(() => {})) as never,
    });
    expect(antigravityLeg(snap)?.connected).toBe(true);
    // Funded means some quota is left (remainingPct > 0). The exact level comes from the live usage meter, so it is not pinned here.
    expect(geminiNeon(snap)?.remainingPct).toBeGreaterThan(0);
  }, 20_000);

  it("keeps a readiness check that finished just after its time cap, so the next snapshot is funded", async () => {
    forgetProbeReadings();
    // The check finishes 400 ms in, after the 300 ms cap, so the snapshot that asked for it reads not ready.
    const late = await snapshotLegs({
      ...quiet,
      probeTimeoutMs: 300,
      readCli: readCliFor(
        () => new Promise((resolve) => setTimeout(() => resolve(ANTIGRAVITY_READY), 400)),
      ) as never,
    });
    expect(antigravityLeg(late)?.connected).toBe(false);
    // Once that late answer has landed, the next snapshot's check still does not finish in time, and it keeps the answer.
    await new Promise((resolve) => setTimeout(resolve, 600));
    const next = await snapshotLegs({
      ...quiet,
      probeTimeoutMs: 300,
      readCli: readCliFor(() => new Promise(() => {})) as never,
    });
    expect(antigravityLeg(next)?.connected).toBe(true);
    expect(geminiNeon(next)?.remainingPct).toBeGreaterThan(0);
  }, 20_000);
});
