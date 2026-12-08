import { describe, expect, it } from "vitest";
import { EXIT_ARM_MS, botsBackStep, nextExitArm } from "../www/back-nav.js";

const list = {
  voiceOpen: false,
  moreOpen: false,
  filesOpen: false,
  routineEditing: false,
  routinesOpen: false,
  editing: false,
  mobileView: "list" as const,
};

describe("bots back", () => {
  it("returns to the bot list from an open chatbot", () => {
    expect(botsBackStep({ ...list, mobileView: "detail" })).toBe("show-list");
  });

  it("does not treat the bot list as something to close", () => {
    expect(botsBackStep(list)).toBe("none");
  });

  it("closes the open layer before leaving the chatbot", () => {
    expect(botsBackStep({ ...list, mobileView: "detail", voiceOpen: true })).toBe("close-voice");
    expect(botsBackStep({ ...list, mobileView: "detail", filesOpen: true })).toBe("close-files");
    expect(botsBackStep({ ...list, mobileView: "detail", editing: true })).toBe("cancel-edit");
    expect(botsBackStep({ ...list, routinesOpen: true, routineEditing: true })).toBe(
      "close-routine-edit",
    );
  });
});

describe("exit on the second back press", () => {
  it("arms on the first press and leaves on the next press inside the window", () => {
    const first = nextExitArm(null, 1_000);
    expect(first.leave).toBe(false);
    const second = nextExitArm(first.armedAt, 1_000 + EXIT_ARM_MS - 1);
    expect(second.leave).toBe(true);
    expect(second.armedAt).toBeNull();
  });

  it("asks again after the window has passed", () => {
    const again = nextExitArm(1_000, 1_000 + EXIT_ARM_MS);
    expect(again.leave).toBe(false);
    expect(again.armedAt).toBe(1_000 + EXIT_ARM_MS);
  });
});
