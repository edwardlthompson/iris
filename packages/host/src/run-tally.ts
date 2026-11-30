/** One running terminal (IDE window or agent) shown in the phone's run tally. */
export interface RunnerEntry {
  label: string;
  activity: string | null;
  since: number | null;
}

export interface WindowBusy {
  title: string;
  busy: boolean;
  activity: string | null;
}

export interface RunTallyInput {
  windows: WindowBusy[];
  antigravity: { busy: boolean; activity: string | null; since: number | null };
  fallback: { busy: boolean; label: string; activity: string | null; since: number | null };
  /** Iris's own latest tool step; only trusted when exactly one Cursor window is busy. */
  cursorFallback: string | null;
  /** Claude Code sessions run outside Iris, already filtered to the ones that are running. */
  claude?: RunnerEntry[];
}

const IDE_SUFFIX = /\s+[—-]\s+(Cursor|Antigravity)\s*$/i;

export function cleanWindowTitle(title: string): string {
  return String(title || "")
    .replace(IDE_SUFFIX, "")
    .trim()
    .slice(0, 60);
}

/** Build the list of terminals that are currently running an agent turn. */
export function buildRunnerTally(input: RunTallyInput): RunnerEntry[] {
  const busyWindows = input.windows.filter((w) => w.busy);
  const single = busyWindows.length === 1;
  const out: RunnerEntry[] = busyWindows.map((w) => {
    const name = cleanWindowTitle(w.title);
    return {
      label: name ? `Cursor · ${name}` : "Cursor",
      activity: w.activity ?? (single ? input.cursorFallback : null),
      since: null,
    };
  });
  if (input.antigravity.busy) {
    out.push({
      label: "Antigravity",
      activity: input.antigravity.activity,
      since: input.antigravity.since,
    });
  }
  if (!out.length && input.fallback.busy) {
    out.push({
      label: input.fallback.label,
      activity: input.fallback.activity,
      since: input.fallback.since,
    });
  }
  out.push(...(input.claude ?? []));
  return out;
}
