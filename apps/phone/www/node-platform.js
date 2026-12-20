/**
 * Which shell is running this page, and whether an agent can drive it remotely.
 *
 * A Tauri webview exposes `__TAURI_INTERNALS__`, which Capacitor/Android never
 * does. Capacitor's plugin proxy returns a function for *any* method name, so
 * probing for a named plugin method cannot distinguish the two shells — the
 * Tauri internals check can.
 */
import { isNativeApp, nativePlugin } from "./native-link.js";

/** Stable platform id for node-action routing: "browser" | "android" | "desktop". */
export function nodePlatformId() {
  if (!nativePlugin()) return "browser";
  if (globalThis.__TAURI_INTERNALS__ || globalThis.__TAURI__) return "desktop";
  return "android";
}

/**
 * Resolves to `{ platform, operable }`. Both native shells can receive agent
 * `node_action` messages; browsers cannot, so agents never wait on them.
 */
export async function nodePlatformInfo() {
  const platform = nodePlatformId();
  if (platform === "browser") return { platform, operable: false };
  if (platform === "desktop") {
    const p = nativePlugin();
    if (p && typeof p.isRemotelyOperable === "function") {
      try {
        const out = await p.isRemotelyOperable();
        return { platform, operable: out?.operable === true };
      } catch {
        /* the shim is present even if the command is unavailable */
      }
    }
    return { platform, operable: true };
  }
  return { platform, operable: isNativeApp() };
}

/** True when `target` names this shell, or is unset / "any" (broadcast). */
export function nodeActionMatches(target) {
  if (!target || target === "any") return true;
  return target === nodePlatformId();
}
