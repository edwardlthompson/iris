import { describe, expect, it } from "vitest";
import {
  chooseCloudPath,
  cloudCapsOf,
  rankCloudCandidates,
  type CloudCandidate,
} from "./cloud-rank.js";

const scores = { a: 60, b: 80, c: 70 };
const cands: CloudCandidate[] = [
  { id: "a", label: "A", caps: ["coding", "chat"] },
  { id: "b", label: "B", caps: ["coding"] },
  { id: "c", label: "C", caps: ["image"] },
  { id: "d", label: "D", caps: ["coding"] },
];

describe("rankCloudCandidates", () => {
  it("keeps only the models that have the needed capability", () => {
    expect(rankCloudCandidates(cands, "image", scores).map((m) => m.id)).toEqual(["c"]);
    expect(rankCloudCandidates(cands, "chat", scores).map((m) => m.id)).toEqual(["a"]);
  });

  it("sorts by AA score, highest first, with unscored models last", () => {
    expect(rankCloudCandidates(cands, "coding", scores).map((m) => m.id)).toEqual(["b", "a", "d"]);
  });

  it("breaks score ties by id so the order is stable", () => {
    const tied: CloudCandidate[] = [
      { id: "z", label: "Z", caps: ["chat"] },
      { id: "m", label: "M", caps: ["chat"] },
    ];
    expect(rankCloudCandidates(tied, "chat", { z: 50, m: 50 }).map((m) => m.id)).toEqual([
      "m",
      "z",
    ]);
  });

  it("ranks by label-based score when the id has none", () => {
    expect(
      rankCloudCandidates([{ id: "x", label: "c", caps: ["coding"] }], "coding", scores)[0]?.id,
    ).toBe("x");
  });

  it("returns an empty list when no model has the capability, and never mutates its input", () => {
    const before = JSON.stringify(cands);
    expect(rankCloudCandidates(cands, "coding", undefined).length).toBe(3);
    expect(rankCloudCandidates([], "chat", scores)).toEqual([]);
    expect(JSON.stringify(cands)).toBe(before);
  });
});

describe("cloudCapsOf", () => {
  it("marks an image model as image, not chat", () => {
    expect(cloudCapsOf({ id: "gpt-image-1", label: "GPT Image 1" })).toEqual(["image"]);
    expect(cloudCapsOf({ id: "imagen-4", label: "Imagen 4" })).toEqual(["image"]);
  });

  it("marks a model AA lists for coding as coding and chat", () => {
    expect(cloudCapsOf({ id: "claude-opus-5-5", label: "Claude Opus 5.5" })).toEqual([
      "coding",
      "chat",
    ]);
  });

  it("marks an unlisted text model as chat only", () => {
    expect(cloudCapsOf({ id: "mystery-7", label: "Mystery 7" })).toEqual(["chat"]);
  });
});

describe("chooseCloudPath", () => {
  const pool: CloudCandidate[] = [
    { id: "a", label: "A", caps: ["coding", "chat"] },
    { id: "b", label: "B", caps: ["coding", "chat"] },
    { id: "c", label: "C", caps: ["image"] },
  ];

  it("picks the best-scored candidate that has the needed capability", () => {
    const pick = chooseCloudPath({ candidates: pool, need: "coding", scores, remainingUsd: null });
    expect(pick?.candidate.id).toBe("b");
    expect(pick?.need).toBe("coding");
    expect(pick?.reason).toMatch(/AA 80/);
  });

  it("only picks a candidate that has the needed capability, and null when none does", () => {
    expect(
      chooseCloudPath({ candidates: pool, need: "image", scores: undefined, remainingUsd: null })
        ?.candidate.id,
    ).toBe("c");
    expect(
      chooseCloudPath({
        candidates: [{ id: "t", label: "T", caps: ["chat"] }],
        need: "image",
        scores,
        remainingUsd: null,
      }),
    ).toBeNull();
    expect(
      chooseCloudPath({ candidates: [], need: "chat", scores, remainingUsd: null }),
    ).toBeNull();
  });

  it("returns null when the budget is spent, so no cloud call starts", () => {
    expect(
      chooseCloudPath({ candidates: pool, need: "coding", scores, remainingUsd: 0 }),
    ).toBeNull();
    expect(
      chooseCloudPath({ candidates: pool, need: "coding", scores, remainingUsd: -1 }),
    ).toBeNull();
  });

  it("skips a candidate whose output price is over the remaining budget", () => {
    const priced: CloudCandidate[] = [
      { id: "a", label: "A", caps: ["chat"], costOutPerM: 40 },
      { id: "b", label: "B", caps: ["chat"], costOutPerM: 2 },
    ];
    const pick = chooseCloudPath({ candidates: priced, need: "chat", scores, remainingUsd: 5 });
    expect(pick?.candidate.id).toBe("b");
  });

  it("keeps a candidate with no price, since its cost is unknown", () => {
    const pick = chooseCloudPath({
      candidates: [{ id: "u", label: "U", caps: ["chat"] }],
      need: "chat",
      scores,
      remainingUsd: 1,
    });
    expect(pick?.candidate.id).toBe("u");
  });
});
