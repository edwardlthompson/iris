import { describe, expect, it } from "vitest";
import { composerKeyAction } from "../www/composer-keys.js";

const key = (k: string, shiftKey = false) => ({ key: k, shiftKey, isComposing: false });

describe("composerKeyAction on a keyboard", () => {
  it("sends on Enter", () => {
    expect(composerKeyAction(key("Enter"))).toBe("send");
  });

  it("starts a new line on Shift+Enter, and does not send", () => {
    expect(composerKeyAction(key("Enter", true))).toBe("newline");
  });

  it("leaves Enter alone while an input method is still composing text", () => {
    expect(composerKeyAction({ key: "Enter", shiftKey: false, isComposing: true })).toBe("default");
  });

  it("leaves every other key alone", () => {
    expect(composerKeyAction(key("a"))).toBe("default");
  });
});

describe("composerKeyAction on a touch screen", () => {
  const touch = { touch: true };

  it("starts a new line on Enter, because the Send button is how a phone sends", () => {
    expect(composerKeyAction(key("Enter"), touch)).toBe("newline");
  });

  it("starts a new line on Shift+Enter as well", () => {
    expect(composerKeyAction(key("Enter", true), touch)).toBe("newline");
  });

  it("still leaves Enter alone while composing", () => {
    expect(composerKeyAction({ key: "Enter", shiftKey: false, isComposing: true }, touch)).toBe(
      "default",
    );
  });
});
