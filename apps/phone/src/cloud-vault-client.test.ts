import { describe, expect, it, vi } from "vitest";
import {
  clearVault,
  CLOUD_KEYS_STORAGE_KEY,
  getVaultStatus,
  runOfflineCloudChat,
  saveKeysToVault,
} from "../www/cloud-direct-chat.js";
import {
  markFirstCloudWarningShown,
  needsFirstCloudWarning,
  resetFirstCloudWarningForTest,
} from "../www/cloud-mode-model.js";

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  };
}

describe("Android Keystore cloud vault & first-run cost warning (#117)", () => {
  it("routes mirrored keys into native Keystore and strips plaintext localStorage", async () => {
    const storage = memStorage();
    storage.setItem(CLOUD_KEYS_STORAGE_KEY, '{"venice":"legacy-plaintext"}');
    const plugin = {
      saveCloudKeys: vi.fn(async ({ keys }) => ({
        ok: true,
        count: Object.keys(keys).length,
        providers: Object.keys(keys),
        backedBy: "android-keystore",
      })),
      cloudKeyStatus: vi.fn(async () => ({
        count: 2,
        providers: ["venice", "cursor"],
        backedBy: "android-keystore",
      })),
      clearCloudKeys: vi.fn(async () => ({ ok: true })),
      cloudDirectChat: vi.fn(async () => ({
        provider: "venice",
        model: "llama-3.3-70b",
        text: "hello offline",
        tokens: 12,
        costUsd: 0.000024,
      })),
    };
    const win = { Capacitor: { Plugins: { IrisLink: plugin } } };
    const saved = await saveKeysToVault({ venice: "vn-k", cursor: "cu-k" }, storage, win);
    expect(saved.count).toBe(2);
    expect(storage.raw.has(CLOUD_KEYS_STORAGE_KEY)).toBe(false);
    expect(await getVaultStatus(storage, win)).toMatchObject({ backedBy: "android-keystore" });

    const reply = await runOfflineCloudChat({ storage, prompt: "hi", win });
    expect(reply.text).toBe("hello offline");
    expect(plugin.cloudDirectChat).toHaveBeenCalledTimes(1);

    await clearVault(storage, win);
    expect(plugin.clearCloudKeys).toHaveBeenCalledTimes(1);
  });

  it("shows first-cloud-run cost warning once per session", () => {
    resetFirstCloudWarningForTest();
    expect(needsFirstCloudWarning("local")).toBe(false);
    expect(needsFirstCloudWarning("cloud")).toBe(true);
    markFirstCloudWarningShown();
    expect(needsFirstCloudWarning("cloud")).toBe(false);
    expect(needsFirstCloudWarning("auto")).toBe(false);
  });
});
