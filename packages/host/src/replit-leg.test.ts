import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEG_CATALOG } from "./legs.js";
import {
  REPLIT_LEG_CAPABILITIES,
  replitLegStatus,
  saveReplitLegState,
  validateReplitWorkspaceUrl,
} from "./replit-leg.js";

describe("Replit Free Mode honest companion leg", () => {
  it("registers replit in LEG_CATALOG and reports UI-only non-headless capabilities", () => {
    const entry = LEG_CATALOG.find((l) => l.id === "replit");
    expect(entry).toBeDefined();
    expect(entry?.label).toMatch(/Replit/i);
    expect(REPLIT_LEG_CAPABILITIES.headless).toBe(false);
    expect(REPLIT_LEG_CAPABILITIES.apiAvailable).toBe(false);
    expect(REPLIT_LEG_CAPABILITIES.acpAvailable).toBe(false);
    expect(REPLIT_LEG_CAPABILITIES.uiOnly).toBe(true);
  });

  it("allows only https Replit workspace URLs", () => {
    expect(validateReplitWorkspaceUrl("https://replit.com/@user/app")).toBe(
      "https://replit.com/@user/app",
    );
    expect(validateReplitWorkspaceUrl("https://demo.replit.app/")).toBe("https://demo.replit.app/");
    expect(validateReplitWorkspaceUrl("http://replit.com/@user/app")).toBeNull();
    expect(validateReplitWorkspaceUrl("https://evil.example.com/@user/app")).toBeNull();
  });

  it("persists mode, workspace URL, and cooldown allowance window", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-replit-"));
    try {
      const now = 10_000;
      saveReplitLegState(
        {
          mode: "power",
          workspaceUrl: "https://replit.com/@ed/demo",
          cooldownEndsAt: now + 60_000,
        },
        home,
        now,
      );
      const status = replitLegStatus(home, now);
      expect(status.state.mode).toBe("power");
      expect(status.launchUrl).toBe("https://replit.com/@ed/demo");
      expect(status.cooldownActive).toBe(true);
      expect(status.cooldownRemainingMs).toBe(60_000);
      expect(() => saveReplitLegState({ workspaceUrl: "https://evil.com/x" }, home)).toThrow(
        /replit\.com/,
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
