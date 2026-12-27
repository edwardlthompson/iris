/**
 * The environment variables a leg's API key can be saved under from the phone. Anything else is refused, so the phone can
 * never set a host setting such as PATH or NODE_OPTIONS. Both save_leg_key and logout_leg read this one list.
 */
export const LEG_KEY_ENV_VARS: ReadonlySet<string> = new Set([
  "VENICE_API_KEY",
  "OPENAI_API_KEY",
  "DEEPSEEK_API_KEY",
  "XAI_API_KEY",
  "KIRO_API_KEY",
  "COPILOT_GITHUB_TOKEN",
]);

export function isLegKeyEnv(name: string): boolean {
  return LEG_KEY_ENV_VARS.has(name);
}
