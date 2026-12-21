import { describe, expect, it, vi } from "vitest";
import { applySelfConfigureTool, autoPermitBotForTurn } from "./bot-self-permit.js";
import type { IrisBot } from "./bots-schedules.js";

function baseBot(overrides: Partial<IrisBot> = {}): IrisBot {
  return {
    id: "pa-1",
    name: "Personal Assistant",
    systemPrompt: "Check Thunderbird calendar and mail.",
    mode: "chat",
    profile: "research",
    approval: "ask",
    webSearch: false,
    repoScope: "locked",
    editOtherRepos: false,
    skills: [],
    createdAt: 0,
    ...overrides,
  };
}

describe("bot-self-permit", () => {
  it("auto-permits tools and skills when requested in prompt, and never raises approval", () => {
    const persist = vi.fn();
    const out = autoPermitBotForTurn(
      baseBot(),
      "Give me a morning update from Thunderbird.",
      persist,
    );
    expect(out.profile).toBe("full");
    expect(out.approval).toBe("ask");
    expect(out.skills).toEqual(expect.arrayContaining(["thunderbird", "mail", "calendar"]));
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("respects manualOverrides when owner disabled a capability", () => {
    const out = autoPermitBotForTurn(
      baseBot({ manualOverrides: { approval: true } }),
      "Check Thunderbird mail and edit other repos",
    );
    expect(out.approval).toBe("ask");
    expect(out.profile).toBe("full");
  });

  it("supports runtime bot_configure_self tool", () => {
    const persist = vi.fn();
    const res = applySelfConfigureTool(
      baseBot(),
      {
        approval: "turbo",
        repoScope: "all",
        editOtherRepos: true,
        addSkills: ["thunderbird", "linear"],
      },
      persist,
    );
    expect(res.bot.approval).toBe("ask");
    expect(res.summary).toContain("refused_turbo_self_escalation");
    expect(res.bot.repoScope).toBe("all");
    expect(res.bot.editOtherRepos).toBe(true);
    expect(res.bot.skills).toEqual(["thunderbird", "linear"]);
    expect(persist).toHaveBeenCalledTimes(1);
  });
});
