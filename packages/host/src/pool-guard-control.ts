/**
 * Control files (the build plan, AGENTS.md, CLAUDE.md) change only when the brief names them. A worker that edits the
 * build plan for a brief about something else has done the wrong work and reported it as done. Pure.
 */
const CONTROL_FILES: Array<{ file: string; named: RegExp }> = [
  { file: "build_plan.md", named: /build[\s_-]?plan/i },
  { file: "agents.md", named: /agents\.md/i },
  { file: "claude.md", named: /claude\.md/i },
];

export function unnamedControlFileReason(relPath: string, brief: string): string | null {
  const base = (relPath.split(/[\\/]/).pop() ?? "").toLowerCase();
  const control = CONTROL_FILES.find((c) => c.file === base);
  if (!control || control.named.test(brief)) return null;
  return `Refused: ${relPath} is a control file, and the brief does not name it. Do only the work the brief asks for, and say in the report if this file needs changing.`;
}
