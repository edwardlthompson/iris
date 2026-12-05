import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { veniceHome } from "./venice-models-cache.js";

/**
 * The Venice API key the host uses. The local LiteLLM proxy reads its key from ~/.iris/litellm.env, so that file comes
 * first. The process environment is the fallback. A host started before the key was saved (setx) has no key in its
 * environment, and the Venice models then never reached the ladder.
 */
export function readVeniceKey(home: string = veniceHome()): string {
  const file = join(home, "litellm.env");
  if (existsSync(file)) {
    try {
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const m = /^VENICE_API_KEY\s*=\s*"?([^"\r\n#]+)"?/.exec(line.trim());
        if (m?.[1]?.trim()) return m[1].trim();
      }
    } catch {
      /* An unreadable file falls through to the environment. */
    }
  }
  return process.env.VENICE_API_KEY?.trim() || "";
}
