import { describe, expect, it } from "vitest";
import {
  loadProgramSort,
  normalizeProgramSort,
  programSourceId,
  remainingPct,
  saveProgramSort,
  sortAlpha,
  sortPrograms,
} from "../www/list-sort.js";
import { nativeUrls } from "../www/native-link.js";

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  } as Storage;
}

describe("sortAlpha", () => {
  it("orders labels alphabetically without touching the input", () => {
    const input = [{ label: "Gemini" }, { label: "claude" }, { label: "Cursor" }];
    const out = sortAlpha(input, (x) => x.label);
    expect(out.map((x) => x.label)).toEqual(["claude", "Cursor", "Gemini"]);
    expect(input[0]?.label).toBe("Gemini");
  });

  it("uses numeric collation so item 2 sorts before item 10", () => {
    expect(sortAlpha(["item 10", "item 2", "item 1"])).toEqual(["item 1", "item 2", "item 10"]);
  });
});

describe("sortPrograms", () => {
  const programs = [
    { name: "Cursor", d7Left: 40, h5Left: 90 },
    { name: "Antigravity", d7Left: 75, h5Left: 10 },
    { name: "Actions", d7Left: null, h5Left: null },
    { name: "Claude Code", d7Left: 10, h5Left: 50 },
  ];
  const names = (mode: string) => sortPrograms(programs, mode).map((p) => p.name);

  it("sorts by name by default", () => {
    expect(names("name")).toEqual(["Actions", "Antigravity", "Claude Code", "Cursor"]);
  });

  it("sorts by remaining ascending, meterless programs last", () => {
    expect(names("left-asc")).toEqual(["Claude Code", "Cursor", "Antigravity", "Actions"]);
  });

  it("sorts by remaining descending, meterless programs still last", () => {
    expect(names("left-desc")).toEqual(["Antigravity", "Cursor", "Claude Code", "Actions"]);
  });

  it("breaks ties by name", () => {
    const tied = [
      { name: "Zed", d7Left: 50 },
      { name: "Alpha", d7Left: 50 },
    ];
    expect(sortPrograms(tied, "left-asc").map((p) => p.name)).toEqual(["Alpha", "Zed"]);
  });

  it("falls back to the 5-hour meter when there is no weekly one", () => {
    expect(remainingPct({ d7Left: null, h5Left: 33 })).toBe(33);
    expect(remainingPct({ d7Left: null, h5Left: null })).toBeNull();
  });

  it("treats an unknown mode as name order", () => {
    expect(normalizeProgramSort("bogus")).toBe("name");
    expect(names("bogus")).toEqual(names("name"));
  });

  it("sorts by the routing source ladder and puts unmapped programs last (S91-05)", () => {
    const items = [
      { name: "Cursor", program: "cursor", d7Left: 40 },
      { name: "Actions", program: "actions", d7Left: null },
      { name: "Antigravity", program: "antigravity-cli", d7Left: 75 },
      { name: "Venice", program: "venice", d7Left: 50 },
      { name: "Claude Code", program: "claude", d7Left: 10 },
    ];
    expect(programSourceId(items[2])).toBe("leg:antigravity");
    expect(programSourceId(items[3])).toBe("pool");
    expect(
      sortPrograms(items, "source-order", {
        sourceOrder: ["leg:antigravity", "pool", "leg:claude", "leg:cursor"],
      }).map((p) => p.name),
    ).toEqual(["Antigravity", "Venice", "Claude Code", "Cursor", "Actions"]);
  });
});

describe("program sort persistence", () => {
  it("defaults to name order when nothing is saved", () => {
    expect(loadProgramSort(memory())).toBe("name");
  });

  it("keeps the saved choice across loads", () => {
    const store = memory();
    saveProgramSort("left-desc", store);
    expect(loadProgramSort(store)).toBe("left-desc");
  });

  it("ignores a corrupted saved value", () => {
    const store = memory();
    store.setItem("iris.programSort", "left-sideways");
    expect(loadProgramSort(store)).toBe("name");
  });
});

describe("nativeUrls", () => {
  it("orders LAN, then the tunnel, then adb loopback, and drops 172.31 addresses", () => {
    const urls = nativeUrls([
      { rung: "lan", ws: "ws://127.0.0.1:7842" },
      { rung: "lan", ws: "ws://192.168.1.20:7842" },
      { rung: "lan", ws: "ws://172.31.0.1:7842" },
      { rung: "tunnel", ws: "wss://host.example.test" },
    ]);
    expect(urls).toEqual([
      "ws://192.168.1.20:7842",
      "wss://host.example.test",
      "ws://127.0.0.1:7842",
    ]);
  });

  it("returns nothing for empty input", () => {
    expect(nativeUrls(undefined)).toEqual([]);
  });
});
