export { ANTIGRAVITY_CAPABILITIES } from "./capabilities.js";
export { processNameProbe, REASON_IDE_CLOSED, type IdeProbe, type IdeClosedReason } from "./ide.js";
export { probeLegStatus, candidacyFlags, type LegStatus } from "./status.js";
export { AntigravityDriver, type IdeBridge, type DriverResult } from "./driver.js";
export {
  submitAntigravityPrompt,
  listAntigravityHistory,
  listAntigravityEditors,
  focusAntigravityEditor,
  scrapeAntigravityUsage,
} from "./cdp-bridge.js";
export { readAntigravityActiveModel, selectAntigravityModel } from "./model-picker-cdp.js";
export {
  openAntigravityRepoNewChat,
  matchAntigravityProject,
  slugAgRepo,
} from "./workspace-cdp.js";
export {
  AntigravitySession,
  type AntigravitySessionOptions,
  type SessionResult,
} from "./session.js";
