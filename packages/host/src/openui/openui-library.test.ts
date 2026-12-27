import { describe, expect, it } from "vitest";
import {
  assertAllowedOpenUIComponent,
  OPENUI_COMPONENT_NAMES,
  OPENUI_COMPONENT_SPECS,
  validateLibraryComponentList,
} from "./library.js";
import { OPENUI_LANG_CORE_VERSION, OPENUI_SYSTEM_PROMPT } from "./prompt.js";

describe("OpenUI eight-component library & shipped prompt (S87-18)", () => {
  it("contains exactly the eight specified components", () => {
    expect([...OPENUI_COMPONENT_NAMES]).toEqual([
      "Card",
      "Text",
      "Table",
      "BarChart",
      "TaskList",
      "Button",
      "Form",
      "CodeBlock",
    ]);
    expect(OPENUI_COMPONENT_SPECS.map((c) => c.name)).toEqual([...OPENUI_COMPONENT_NAMES]);
  });

  it("refuses any ninth or unknown component", () => {
    expect(() => assertAllowedOpenUIComponent("Modal")).toThrow(/refused/i);
    expect(() => validateLibraryComponentList([...OPENUI_COMPONENT_NAMES, "Modal"])).toThrow(
      /at most 8/i,
    );
  });

  it("stays in lockstep with the shipped @openuidev/lang-core prompt (drift test)", () => {
    expect(OPENUI_LANG_CORE_VERSION).toBe("1.4.2");
    for (const name of OPENUI_COMPONENT_NAMES) {
      expect(OPENUI_SYSTEM_PROMPT, `Missing signature for ${name}`).toMatch(
        new RegExp(`^${name}\\(`, "m"),
      );
    }
    const sigMatches = [...OPENUI_SYSTEM_PROMPT.matchAll(/^([A-Z][A-Za-z]+)\(/gm)].map((m) => m[1]);
    expect(sigMatches).toEqual([...OPENUI_COMPONENT_NAMES]);
  });
});
