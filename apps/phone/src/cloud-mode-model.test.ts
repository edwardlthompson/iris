import { describe, expect, it } from "vitest";
import {
  CLOUD_MODE_STORAGE_KEY,
  CLOUD_MODES,
  DEFAULT_CLOUD_MODE,
  cleanCloudMode,
  cloudModeBadge,
  cloudModeHint,
  loadCloudMode,
  UNREACHABLE_PROMPT,
  cloudBannerText,
  cloudImageFields,
  cloudPromptFields,
  needsCloudConfirm,
  saveCloudMode,
  unreachableAction,
} from "../www/cloud-mode-model.js";

describe("cloud mode default", () => {
  it("starts in Local, and a fresh or unknown value never becomes Cloud", () => {
    expect(DEFAULT_CLOUD_MODE).toBe("local");
    expect(cleanCloudMode(undefined)).toBe("local");
    expect(cleanCloudMode(null)).toBe("local");
    expect(cleanCloudMode("turbo")).toBe("local");
    expect(cleanCloudMode("CLOUD")).toBe("local");
  });

  it("keeps the three valid modes as they are", () => {
    expect(cleanCloudMode("cloud")).toBe("cloud");
    expect(cleanCloudMode("auto")).toBe("auto");
    expect(CLOUD_MODES.map((m) => m.id)).toEqual(["local", "cloud", "auto"]);
  });

  it("uses a stable storage key", () => {
    expect(CLOUD_MODE_STORAGE_KEY).toBe("iris.cloudMode");
  });
});

describe("cloud mode confirmation", () => {
  it("asks before entering Cloud or Auto from Local", () => {
    expect(needsCloudConfirm("local", "cloud")).toBe(true);
    expect(needsCloudConfirm("local", "auto")).toBe(true);
  });

  it("never asks when switching back to Local", () => {
    expect(needsCloudConfirm("cloud", "local")).toBe(false);
    expect(needsCloudConfirm("auto", "local")).toBe(false);
  });

  it("does not ask when the mode is unchanged", () => {
    expect(needsCloudConfirm("cloud", "cloud", true)).toBe(false);
    expect(needsCloudConfirm("local", "local")).toBe(false);
  });

  it("moves between Cloud and Auto without asking unless confirm-every-time is on", () => {
    expect(needsCloudConfirm("cloud", "auto")).toBe(false);
    expect(needsCloudConfirm("auto", "cloud")).toBe(false);
    expect(needsCloudConfirm("cloud", "auto", true)).toBe(true);
    expect(needsCloudConfirm("auto", "cloud", true)).toBe(true);
  });

  it("treats an unknown starting value as Local", () => {
    expect(needsCloudConfirm(undefined, "cloud")).toBe(true);
  });
});

describe("cloud mode header badge", () => {
  it("shows a green PC HOST pill in Local", () => {
    expect(cloudModeBadge("local")).toEqual({ text: "PC HOST", tone: "ok", icon: "" });
  });

  it("shows a warning CLOUD MODE pill in Cloud", () => {
    expect(cloudModeBadge("cloud")).toEqual({ text: "CLOUD MODE", tone: "warn", icon: "warning" });
  });

  it("shows a warning AUTO pill in Auto", () => {
    expect(cloudModeBadge("auto")).toEqual({ text: "AUTO", tone: "warn", icon: "warning" });
  });

  it("gives the Settings hint for the current mode", () => {
    expect(cloudModeHint("cloud")).toMatch(/bills your cloud accounts/);
    expect(cloudModeHint("bogus")).toBe(cloudModeHint("local"));
  });
});

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

describe("cloud mode persistence", () => {
  it("loads Local when nothing is stored", () => {
    expect(loadCloudMode(memoryStorage())).toBe("local");
  });

  it("round-trips a saved mode", () => {
    const store = memoryStorage();
    saveCloudMode(store, "auto");
    expect(store.data["iris.cloudMode"]).toBe("auto");
    expect(loadCloudMode(store)).toBe("auto");
  });

  it("never loads a bad stored value as Cloud", () => {
    expect(loadCloudMode(memoryStorage({ "iris.cloudMode": "cloud-ish" }))).toBe("local");
  });

  it("saves only a valid mode, so junk becomes Local", () => {
    const store = memoryStorage();
    expect(saveCloudMode(store, "bogus")).toBe("local");
    expect(store.data["iris.cloudMode"]).toBe("local");
  });

  it("survives a storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadCloudMode(broken)).toBe("local");
    expect(saveCloudMode(broken, "cloud")).toBe("cloud");
    expect(loadCloudMode(undefined)).toBe("local");
  });
});

describe("host unreachable action (#24)", () => {
  it("prompts Switch to Cloud in Local, switches on its own only in Auto, and does nothing in Cloud", () => {
    expect(unreachableAction("local")).toBe("prompt");
    expect(unreachableAction("auto")).toBe("cloud");
    expect(unreachableAction("cloud")).toBe("none");
  });

  it("treats a bad mode as Local, so it prompts and never switches on its own", () => {
    expect(unreachableAction("bogus")).toBe("prompt");
    expect(unreachableAction(undefined)).toBe("prompt");
  });

  it("gives the prompt text the row asks for", () => {
    expect(UNREACHABLE_PROMPT).toBe("Host unreachable. Switch to Cloud?");
  });
});

describe("persistent cloud banner (#23)", () => {
  it("shows nothing in Local and a warning line in Cloud and Auto", () => {
    expect(cloudBannerText("local")).toBe("");
    expect(cloudBannerText("cloud")).toMatch(/Cloud mode/);
    expect(cloudBannerText("cloud")).toMatch(/bills/);
    expect(cloudBannerText("auto")).toMatch(/Auto/);
  });
});

describe("cloud prompt fields", () => {
  // BUILD_PLAN #29 and #30: Cloud mode asks the host to lock the prompt to one cloud path, with the daily cap when one
  // is set. Local and Auto add nothing, so the host routes as it does today.
  it("adds nothing in Local or Auto", () => {
    expect(cloudPromptFields("local", 5)).toEqual({});
    expect(cloudPromptFields("auto", 5)).toEqual({});
    expect(cloudPromptFields(undefined, null)).toEqual({});
  });

  it("tells the host to lock the prompt to a cloud path", () => {
    expect(cloudPromptFields("cloud", null)).toEqual({ cloudMode: "cloud" });
  });

  it("adds the daily cap only when it is a positive number", () => {
    expect(cloudPromptFields("cloud", 5)).toEqual({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    expect(cloudPromptFields("cloud", 0)).toEqual({ cloudMode: "cloud" });
    expect(cloudPromptFields("cloud", -3)).toEqual({ cloudMode: "cloud" });
    expect(cloudPromptFields("cloud", "x")).toEqual({ cloudMode: "cloud" });
  });
});

describe("cloud image fields (BUILD_PLAN #28)", () => {
  it("adds the cloud flag to an image request only in Cloud mode", () => {
    expect(cloudImageFields("cloud")).toEqual({ cloudMode: "cloud" });
    expect(cloudImageFields("local")).toEqual({});
    expect(cloudImageFields("auto")).toEqual({});
    expect(cloudImageFields("bogus")).toEqual({});
  });

  it("carries the daily cap with a picture, as it does with a prompt", () => {
    expect(cloudImageFields("cloud", 5)).toEqual({ cloudMode: "cloud", cloudDailyCapUsd: 5 });
    expect(cloudImageFields("cloud", 0)).toEqual({ cloudMode: "cloud" });
  });
});
