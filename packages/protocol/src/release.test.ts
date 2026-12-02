import { describe, expect, it } from "vitest";
import { ReleaseEventSchema } from "./release.js";

const good = {
  v: 1,
  type: "release",
  repo: "acme/widget",
  tag: "v1.2.0",
  name: "v1.2.0",
  url: "https://github.com/acme/widget/releases/tag/v1.2.0",
  outcome: "finished",
  at: "2026-11-30T10:05:00.000Z",
};

describe("ReleaseEventSchema", () => {
  it("accepts a finished release from a GitHub repo", () => {
    expect(ReleaseEventSchema.parse(good)).toEqual(good);
  });

  it("accepts a failed release, and no other outcome", () => {
    expect(ReleaseEventSchema.safeParse({ ...good, outcome: "failed" }).success).toBe(true);
    expect(ReleaseEventSchema.safeParse({ ...good, outcome: "pending" }).success).toBe(false);
  });

  it("accepts only a GitHub https release link", () => {
    expect(
      ReleaseEventSchema.safeParse({
        ...good,
        url: "https://evil.example/acme/widget/releases/tag/v1.2.0",
      }).success,
    ).toBe(false);
    expect(
      ReleaseEventSchema.safeParse({
        ...good,
        url: "http://github.com/acme/widget/releases/tag/v1.2.0",
      }).success,
    ).toBe(false);
  });

  it("needs the repo as owner/name", () => {
    expect(ReleaseEventSchema.safeParse({ ...good, repo: "widget" }).success).toBe(false);
    expect(ReleaseEventSchema.safeParse({ ...good, repo: "acme/widget/extra" }).success).toBe(
      false,
    );
  });

  it("refuses an unknown field, another version, another type or a bad time", () => {
    expect(ReleaseEventSchema.safeParse({ ...good, token: "x" }).success).toBe(false);
    expect(ReleaseEventSchema.safeParse({ ...good, v: 2 }).success).toBe(false);
    expect(ReleaseEventSchema.safeParse({ ...good, type: "agent.text" }).success).toBe(false);
    expect(ReleaseEventSchema.safeParse({ ...good, at: "yesterday" }).success).toBe(false);
  });
});
