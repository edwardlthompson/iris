import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  canDisconnect,
  legChangeMessage,
  legChangeNote,
  splitLegsForSheet,
} from "../www/leg-disconnect-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

const legs = [
  { id: "grok", label: "Grok Build", disconnectable: true, connected: false, disconnected: true },
  { id: "cursor", label: "Grok Build", disconnectable: true, connected: true },
  { id: "claude", label: "Claude Code", connected: true },
];

describe("the Legs sheet's disconnect state", () => {
  it("splits the legs in use from the ones disconnected in Iris", () => {
    const { live, off } = splitLegsForSheet(legs);
    expect(live.map((l) => l.id)).toEqual(["cursor", "claude"]);
    expect(off.map((l) => l.id)).toEqual(["grok"]);
  });

  it("copes with no legs yet", () => {
    expect(splitLegsForSheet(undefined)).toEqual({ live: [], off: [] });
  });

  it("offers Disconnect only on command-line legs that are in use", () => {
    expect(canDisconnect(legs[1])).toBe(true);
    expect(canDisconnect(legs[0])).toBe(false);
    expect(canDisconnect(legs[2])).toBe(false);
  });

  it("builds the message the host expects for each change", () => {
    expect(legChangeMessage("grok", true)).toEqual({ type: "leg_disconnect", leg: "grok" });
    expect(legChangeMessage("grok", false)).toEqual({ type: "leg_connect", leg: "grok" });
  });

  it("says what happened, in words the phone can show", () => {
    expect(legChangeNote({ ok: true, disconnected: true }, "Grok Build")).toBe(
      "Grok Build is disconnected. Iris will not use it.",
    );
    expect(legChangeNote({ ok: true, disconnected: false }, "Grok Build")).toBe(
      "Grok Build is connected again.",
    );
    expect(
      legChangeNote(
        { ok: false, detail: "That leg cannot be disconnected from Iris." },
        "Grok Build",
      ),
    ).toBe("That leg cannot be disconnected from Iris.");
    expect(legChangeNote({ ok: false }, "Grok Build")).toBe("Could not change Grok Build.");
  });
});

describe("the wiring in the phone", () => {
  it("the Legs sheet offers the controls", () => {
    const src = readFileSync(join(www, "tools-ui.js"), "utf8");
    expect(src).toContain('from "./legs-list-model.js"');
    expect(src).toContain("[data-leg-disconnect]");
    expect(src).toContain("[data-leg-connect]");
  });

  it("the app sends the change and refreshes the legs when the host answers", () => {
    const src = readFileSync(join(www, "boot.js"), "utf8");
    expect(src).toContain("legChangeMessage(");
    expect(src).toContain('msg.type === "leg_disconnect_result"');
  });
});
