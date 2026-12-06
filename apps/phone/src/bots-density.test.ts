import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BOTS_DENSITY_DEFAULT,
  BOTS_DENSITY_KEY,
  botsDensitySwitchHtml,
  normalizeBotsDensity,
  readBotsDensity,
  saveBotsDensity,
} from "../www/bots-density.js";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, "../www/css/bots-tab.css"), "utf8");
const botsTab = readFileSync(resolve(here, "../www/bots-tab.js"), "utf8");

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => (data.has(key) ? (data.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("the Bots page starts on Compact", () => {
  it("the default is compact, and any value other than comfortable reads as compact", () => {
    expect(BOTS_DENSITY_DEFAULT).toBe("compact");
    expect(normalizeBotsDensity(undefined)).toBe("compact");
    expect(normalizeBotsDensity("")).toBe("compact");
    expect(normalizeBotsDensity("roomy")).toBe("compact");
    expect(normalizeBotsDensity("comfortable")).toBe("comfortable");
  });

  it("reads the saved choice, and falls back to compact when storage is missing or throws", () => {
    expect(readBotsDensity(undefined)).toBe("compact");
    expect(readBotsDensity(memoryStorage())).toBe("compact");
    expect(readBotsDensity(memoryStorage({ [BOTS_DENSITY_KEY]: "comfortable" }))).toBe(
      "comfortable",
    );
    const broken = {
      getItem: () => {
        throw new Error("storage denied");
      },
      setItem: () => {},
    };
    expect(readBotsDensity(broken)).toBe("compact");
  });

  it("saves the choice and returns what was stored, and a storage that throws only loses the save", () => {
    const store = memoryStorage();
    expect(saveBotsDensity("comfortable", store)).toBe("comfortable");
    expect(store.data.get(BOTS_DENSITY_KEY)).toBe("comfortable");
    expect(saveBotsDensity("junk", store)).toBe("compact");
    expect(store.data.get(BOTS_DENSITY_KEY)).toBe("compact");
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error("storage full");
      },
    };
    expect(saveBotsDensity("comfortable", broken)).toBe("comfortable");
  });
});

describe("the density switch", () => {
  it("shows Comfortable, then Compact, with Compact pressed by default", () => {
    const html = botsDensitySwitchHtml(undefined);
    expect(html.indexOf("Comfortable")).toBeLessThan(html.indexOf("Compact"));
    expect(html).toMatch(/data-density="compact"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/data-density="comfortable"[^>]*aria-pressed="false"/);
    expect(html).toMatch(/data-bt="density"/);
  });

  it("presses Comfortable when that is the saved choice", () => {
    expect(botsDensitySwitchHtml("comfortable")).toMatch(
      /data-density="comfortable"[^>]*aria-pressed="true"/,
    );
  });
});

describe("both densities render on the Bots page", () => {
  it("the page marks its density on the root and puts the switch in the rail", () => {
    expect(botsTab).toMatch(/from "\.\/bots-density\.js"/);
    expect(botsTab).toMatch(/botsDensitySwitchHtml\(density\)/);
    expect(botsTab).toMatch(/dataset\.density\s*=\s*density/);
  });

  it("comfortable adds room around messages and the rail header, and the switch is styled and focusable", () => {
    expect(css).toMatch(
      /#botsView\[data-density="comfortable"\] \.botsThread \{[^}]*gap: 1[4-9]px;/,
    );
    expect(css).toMatch(
      /#botsView\[data-density="comfortable"\] \.botMsg \{[^}]*padding: 1[2-9]px/,
    );
    expect(css).toMatch(/#botsView\[data-density="comfortable"\] \.botsRailHead \{[^}]*padding:/);
    expect(css).toMatch(/\.botsDensityBtn\.on \{/);
    expect(css).toMatch(/\.botsDensityBtn:focus-visible \{/);
  });
});
