import { describe, expect, it, vi } from "vitest";
import { keepStoragePersistent } from "../www/persist-storage.js";

describe("durable pairing storage (Dec 2026: the saved pairing must survive browser cleanup)", () => {
  it("asks the browser to keep the app's storage", async () => {
    const storage = { persisted: vi.fn(async () => false), persist: vi.fn(async () => true) };
    expect(await keepStoragePersistent(storage)).toBe(true);
    expect(storage.persist).toHaveBeenCalledTimes(1);
  });

  it("does not ask again once the browser has granted it", async () => {
    const storage = { persisted: async () => true, persist: vi.fn(async () => true) };
    expect(await keepStoragePersistent(storage)).toBe(true);
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it("reports false where there is no storage API, and when the browser refuses", async () => {
    expect(await keepStoragePersistent(undefined)).toBe(false);
    expect(
      await keepStoragePersistent({ persisted: async () => false, persist: async () => false }),
    ).toBe(false);
  });

  it("never throws", async () => {
    expect(
      await keepStoragePersistent({
        persist: () => {
          throw new Error("denied");
        },
      }),
    ).toBe(false);
  });
});
