export interface MeetingActionItem {
  owner: string;
  text: string;
  due?: string;
}

export interface MeetingSummary {
  title: string;
  speakers: string[];
  lineCount: number;
  summary: string;
  actionItems: MeetingActionItem[];
  markdown: string;
}

const ACTION_RE =
  /\b(todo|action item|will send|will follow up|will review|will fix|need to|needs to|by friday|by monday|by tomorrow|due )\b/i;
const DUE_RE =
  /\b(by (?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|\d{4}-\d{2}-\d{2}))\b/i;

/** Parse a speaker-diarized transcript into structured notes, speakers, and action items (B-030). */
export function summarizeMeetingTranscript(title: string, rawTranscript: string): MeetingSummary {
  const lines = String(rawTranscript || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const speakerSet = new Set<string>();
  const actionItems: MeetingActionItem[] = [];
  const bullets: string[] = [];

  for (const line of lines) {
    const m = /^([A-Z][A-Za-z0-9 ._-]{0,30}):\s+(.+)$/.exec(line);
    const speaker = m ? m[1]!.trim() : "Speaker";
    const text = m ? m[2]!.trim() : line;
    if (m) speakerSet.add(speaker);
    if (bullets.length < 8) bullets.push(`- **${speaker}:** ${text.slice(0, 180)}`);
    if (ACTION_RE.test(text)) {
      const dueM = DUE_RE.exec(text);
      actionItems.push({
        owner: speaker,
        text: text.slice(0, 200),
        ...(dueM?.[1] ? { due: dueM[1] } : {}),
      });
    }
  }

  const speakers = [...speakerSet];
  const summary = bullets.join("\n") || "(empty transcript)";
  const markdown = [
    `# ${title || "Meeting Notes"}`,
    "",
    `**Participants:** ${speakers.length ? speakers.join(", ") : "Unknown"}`,
    `**Lines:** ${lines.length}`,
    "",
    "## Highlights",
    summary,
    "",
    "## Action Items",
    ...(actionItems.length
      ? actionItems.map((a) => `- [ ] **${a.owner}:** ${a.text}${a.due ? ` _(${a.due})_` : ""}`)
      : ["- (No action items detected)"]),
    "",
  ].join("\n");

  return {
    title: title || "Meeting Notes",
    speakers,
    lineCount: lines.length,
    summary,
    actionItems,
    markdown,
  };
}
