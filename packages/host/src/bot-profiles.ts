export type BotProfile = "research" | "analyst" | "repo_watcher" | "full";

const RESEARCH_OMIT = [
  "edit_file",
  "write_file",
  "delete_file",
  "propose_patch",
  "propose_command",
];
const ANALYST_OMIT = ["edit_file", "propose_patch"];
const WATCHER_OMIT = ["edit_file", "write_file", "delete_file", "propose_patch", "propose_command"];

/**
 * Every tool that changes files, runs a command, or acts outside Iris. A read-only repo bot, one that reads all of the
 * owner's repos, is given none of them. Reading tools such as list_repos, read_file and grep_search stay on.
 */
export const READ_ONLY_OMIT: readonly string[] = [
  "edit_file",
  "write_file",
  "delete_file",
  "atomic_edit",
  "ast_rewrite",
  "notebook_edit",
  "propose_patch",
  "propose_command",
  "shell_session",
  "git_helper",
  "spawn_subagents",
  "save_skill",
  "device_action",
  "browser_action",
  "mcp_call",
];

export const BOT_PROFILES: readonly BotProfile[] = ["research", "analyst", "repo_watcher", "full"];

/** A profile from the phone, so any value may arrive. Anything that is not a known profile reads as none. */
export function parseBotProfile(raw: unknown): BotProfile | undefined {
  return BOT_PROFILES.find((p) => p === raw);
}

/** Map a bot's capability profile + webSearch flag into pool-runtime tool exclusions. */
export function resolveBotProfileTools(
  profile: BotProfile | undefined,
  webSearch: boolean | undefined,
): { chatOnly: boolean; omitTools: string[] } {
  const omit = new Set<string>();
  if (webSearch === false) {
    omit.add("web_search");
    omit.add("web_fetch");
  }
  switch (profile) {
    case "research":
      for (const t of RESEARCH_OMIT) omit.add(t);
      return { chatOnly: true, omitTools: [...omit] };
    case "analyst":
      for (const t of ANALYST_OMIT) omit.add(t);
      return { chatOnly: true, omitTools: [...omit] };
    case "repo_watcher":
      for (const t of WATCHER_OMIT) omit.add(t);
      return { chatOnly: false, omitTools: [...omit] };
    case "full":
      return { chatOnly: false, omitTools: [...omit] };
    default:
      return { chatOnly: true, omitTools: [...omit] };
  }
}
