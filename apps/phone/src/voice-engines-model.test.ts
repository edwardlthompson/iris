import { describe, expect, it } from "vitest";
import {
  engineCard,
  engineCards,
  progressLine,
  rankLabel,
  settingsForEngine,
} from "../www/voice-engines-model.js";

const base = {
  id: "kokoro",
  label: "Kokoro 82M",
  rank: 1,
  blurb: "Most natural.",
  downloadMb: 350,
  installed: false,
  running: false,
  url: "http://127.0.0.1:8880/v1/audio/speech",
};

describe("voice engine cards", () => {
  it("offers Install for an engine that is not on disk", () => {
    const card = engineCard(base);
    expect(card.actions.map((a: { id: string }) => a.id)).toEqual(["install"]);
    expect(card.status).toContain("350 MB");
    expect(card.rankLabel).toBe("Best");
  });

  it("offers Start for an installed engine that is stopped", () => {
    const card = engineCard({ ...base, installed: true });
    expect(card.actions.map((a: { id: string }) => a.id)).toEqual(["start"]);
  });

  it("offers Use and Stop for a running engine that is not chosen, and Stop alone when it is", () => {
    const running = { ...base, installed: true, running: true };
    expect(engineCard(running).actions.map((a: { id: string }) => a.id)).toEqual(["use", "stop"]);
    const chosen = engineCard(running, { chosen: true });
    expect(chosen.actions.map((a: { id: string }) => a.id)).toEqual(["stop"]);
    expect(chosen.status).toContain("in use");
  });

  it("shows a progress bar while an install runs, and hides the buttons", () => {
    const card = engineCard(base, {
      progress: { pct: 42, phase: "working", detail: "Downloading kokoro-v1.0.onnx" },
      busy: true,
    });
    expect(card.pct).toBe(42);
    expect(card.detail).toContain("Downloading");
    expect(card.actions).toEqual([]);
  });

  it("keeps the error text and the bar at the last percent", () => {
    const card = engineCard(base, {
      progress: { pct: 60, phase: "error", detail: "Could not download the model" },
    });
    expect(card.error).toBe(true);
    expect(card.pct).toBe(60);
    expect(card.showProgress).toBe(true);
    expect(card.actions.map((a: { id: string }) => a.id)).toEqual(["install"]);
  });

  it("does not let a second engine start while one install runs", () => {
    const card = engineCard(base, { busy: true });
    expect(card.actions).toEqual([]);
  });

  it("marks the card that the Live view is speaking with", () => {
    const cards = engineCards([{ ...base, installed: true, running: true }], {
      chosenUrl: base.url,
    });
    expect(cards[0]!.chosen).toBe(true);
  });

  it("clamps progress and reads the phase flags", () => {
    expect(progressLine({ pct: 140, phase: "ready" })).toEqual({
      pct: 100,
      detail: "",
      error: false,
      ready: true,
    });
    expect(progressLine(null)).toBeNull();
  });

  it("labels the ranks best, lighter and basic", () => {
    expect([1, 2, 3].map(rankLabel)).toEqual(["Best", "Lighter", "Basic"]);
  });

  it("makes an engine the neural voice at its own address", () => {
    expect(settingsForEngine(base)).toEqual({
      quality: "neural",
      url: "http://127.0.0.1:8880/v1/audio/speech",
    });
  });
});
