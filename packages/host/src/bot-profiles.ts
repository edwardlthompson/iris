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
