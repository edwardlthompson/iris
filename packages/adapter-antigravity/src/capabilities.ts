import type { Capabilities } from "@iris/protocol";

/**
 * Live Antigravity path is `agy acp` (headless CLI). The IDE CDP adapter remains for optional window busy / fallback.
 * thought_level maps to effortSelect; `agy usage --json` covers quotaReporting.
 */
export const ANTIGRAVITY_CAPABILITIES: Capabilities = {
  headless: true,
  streaming: true,
  toolApproval: true,
  imageInput: false,
  planMode: true,
  modelSelect: true,
  effortSelect: true,
  resume: true,
  costReporting: false,
  quotaReporting: true,
  worktree: false,
  baseUrlOverride: false,
};
