/**
 * Asks the browser to keep this app's storage. The saved pairing lives in that storage, and without this grant the browser
 * may clear it under space pressure, so the phone forgets its pairing (Dec 2026). Resolves true when the storage is
 * persistent, false otherwise. It never throws, so a browser without the API just keeps its default behaviour.
 *
 * @param {{ persisted?: () => Promise<boolean>, persist?: () => Promise<boolean> } | undefined} storage
 *   navigator.storage, or undefined where the browser has none.
 */
export async function keepStoragePersistent(storage) {
  try {
    if (!storage || typeof storage.persist !== "function") return false;
    if (typeof storage.persisted === "function" && (await storage.persisted())) return true;
    return (await storage.persist()) === true;
  } catch {
    return false;
  }
}
