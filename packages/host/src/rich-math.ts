/**
 * Offline math delimiter parser & safe Unicode/HTML fallback formatter (INSP-28).
 * Zero CDN or external script dependency — works offline on Android and desktop WebViews.
 */

export type MathSegment =
  | { kind: "text"; value: string }
  | { kind: "inline"; latex: string }
  | { kind: "display"; latex: string };

const MATH_RE = /\$\$([\s\S]+?)\$\$|(?<!\\)\$([^\n$]+?)(?<!\\)\$/g;

export function parseMathSegments(markdown: string): MathSegment[] {
  const out: MathSegment[] = [];
  let last = 0;
  MATH_RE.lastIndex = 0;
  for (const m of markdown.matchAll(MATH_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ kind: "text", value: markdown.slice(last, idx) });
    if (m[1] !== undefined) out.push({ kind: "display", latex: m[1].trim() });
    else if (m[2] !== undefined) out.push({ kind: "inline", latex: m[2].trim() });
    last = idx + m[0].length;
  }
  if (last < markdown.length) out.push({ kind: "text", value: markdown.slice(last) });
  return out;
}
