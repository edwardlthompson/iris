import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deleteBotSecret,
  listBotSecretOrigins,
  resolveSecretForOrigin,
  saveBotSecret,
} from "./secrets.js";
import {
  cancelSignInHandoff,
  completeSignInHandoff,
  listPendingHandoffs,
  requestSignInHandoff,
} from "./handoff.js";

describe("browser secrets & sign-in handoff (Phase 4c)", () => {
  it("encrypts per-bot secrets at rest and never exposes values in origin listings", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-sec-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      saveBotSecret("bot1", "https://example.com/login", {
        username: "alice",
        password: "s3cr3t-value",
      });
      const origins = listBotSecretOrigins("bot1");
      expect(origins).toEqual([
        { origin: "https://example.com", fields: ["username", "password"] },
      ]);
      expect(JSON.stringify(origins)).not.toContain("s3cr3t-value");
      expect(resolveSecretForOrigin("bot1", "https://example.com/app", "password")).toBe(
        "s3cr3t-value",
      );
      expect(deleteBotSecret("bot1", "https://example.com")).toBe(true);
      expect(resolveSecretForOrigin("bot1", "https://example.com", "password")).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("tracks sign-in handoffs from pending to completed or cancelled", () => {
    const h1 = requestSignInHandoff("bot1", "https://github.com/login", "2FA required");
    const h2 = requestSignInHandoff("bot1", "https://mail.google.com", "Login required");
    expect(listPendingHandoffs("bot1").map((h) => h.id)).toContain(h1.id);
    expect(completeSignInHandoff(h1.id)?.status).toBe("completed");
    expect(cancelSignInHandoff(h2.id)?.status).toBe("cancelled");
    expect(listPendingHandoffs("bot1").some((h) => h.id === h1.id || h.id === h2.id)).toBe(false);
  });
});
