/**
 * The readable profile: a few plain sentences about the owner, written from the stored profile. It reads the style
 * settings and the stored notes for keywords, and counts the routines Iris has seen. It never copies a stored sentence,
 * so the profile reads as a description of the person rather than a log of orders. Pure: no DOM, no network.
 */

/** Plain words for the workflow keys the host records (see PATTERN_RULES in packages/host/src/user-profile.ts). */
const ROUTINE_WORDS = {
  sync_devices: "keeping the phone and desktop apps in step",
  ship_release: "cutting and shipping releases",
  morning_briefing: "starting the day with a briefing",
  build_plan_work: "working through the build plan",
  repo_health: "checking CI and dependency updates",
};

const has = (items, re) => (items || []).some((s) => re.test(String(s)));

/** The number of stored notes of every kind, so the saved list can say how many it holds. */
function savedCountOf(p) {
  return (
    (p.roleAndLife || []).length +
    (p.interactionStyle || []).length +
    (p.codingGoals || []).length +
    (p.notes || []).length
  );
}

/** A list of phrases as one sentence's tail: "a", "a and b", "a, b, and c". */
function joinWords(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function whoLines(p) {
  const lines = [];
  if (has(p.roleAndLife, /\b(kids?|family|wife|husband|daughter|son)\b/i)) lines.push("You plan around family time.");
  if (has(p.roleAndLife, /\b(commute|morning|sleep|schedule|routine|daily)\b/i))
    lines.push("You think in daily routines, mornings and commutes included.");
  if (has(p.roleAndLife, /\b(work|job|client|boss|office)\b/i)) lines.push("You are working through a job alongside the app.");
  if ((p.roleAndLife || []).length && lines.length === 0) lines.push("Iris has learned some of your daily context.");
  return lines;
}

function buildingLines(p) {
  const goals = (p.codingGoals || []).length;
  if (!goals) return [];
  const lines = [`You have described ${goals} app goal${goals === 1 ? "" : "s"} to Iris.`];
  if (has(p.codingGoals, /\biris\b/i)) lines.push("You are building Iris itself, the agent you run from your phone and PC.");
  if (has(p.codingGoals, /\bandroid\b/i)) lines.push("You are building Android apps and check them on real devices.");
  if (has(p.codingGoals, /\bdesktop\b/i)) lines.push("You are building a desktop app that sits beside the host.");
  if (has(p.codingGoals, /\bbots?\b/i)) lines.push("You want bots that run on a schedule.");
  return lines;
}

function workLines(p) {
  const s = p.styleFingerprint || {};
  const lines = [];
  // The defaults (balanced pacing, casual, neutral, the mirror setting) say nothing, so only what Iris has learned or the
  // owner has chosen away from the default is written down.
  if (s.pacing === "terse") lines.push("You write short messages and expect short, direct answers.");
  else if (s.pacing === "detailed") lines.push("You write detailed briefs and expect thorough answers.");
  if (s.formality === "blunt") lines.push("You want blunt answers without padding.");
  else if (s.formality === "formal") lines.push("You prefer a formal tone.");
  if (s.warmth === "warm") lines.push("You like a warm, friendly reply.");
  if (s.warmth === "bossy_subordinate") lines.push("You want Iris to act first and talk less.");
  if (s.profanityAllowed) lines.push("You are fine with casual profanity and banter.");
  if (has(p.interactionStyle, /\bconcise\b/i)) lines.push("You want concise answers.");
  if (has(p.interactionStyle, /without asking|autonomous|leave the human/i))
    lines.push("You want routine steps done without stopping to ask.");
  if (has(p.interactionStyle, /friendly|personal/i)) lines.push("You want replies that feel personal.");
  const mode = p.mirrorMode;
  if (mode === "professional") lines.push("Iris keeps a crisp, professional tone with you.");
  else if (mode === "unfiltered") lines.push("Iris banters with you.");
  return lines;
}

function routineLines(p) {
  const seen = Object.entries(p.repeatedPatterns || {})
    .filter(([, n]) => Number(n) >= 2)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 4)
    .map(([key]) => ROUTINE_WORDS[key] || String(key).replace(/_/g, " "));
  if (!seen.length) return [];
  return [`You often come back to ${joinWords(seen)}.`];
}

function avoidLines(p) {
  const s = p.styleFingerprint || {};
  const lines = [];
  if (s.pacing === "terse") lines.push("Don't pad short requests with long preambles.");
  if (s.warmth === "bossy_subordinate") lines.push("Don't pad replies with chatter.");
  return lines;
}

/**
 * The profile as the sheet shows it: a headline, one intro line, and the sections that have something to say. The
 * `savedCount` is the number of stored notes behind it.
 */
export function profileSummary(profile) {
  const p = profile || {};
  const name = String(p.displayName || "").trim();
  const sections = [
    ["Who you are", whoLines(p)],
    ["What you are building", buildingLines(p)],
    ["How you work", workLines(p)],
    ["Your routines", routineLines(p)],
    ["Avoid", avoidLines(p)],
  ]
    .filter(([, lines]) => lines.length)
    .map(([title, lines]) => ({ title, lines }));
  const savedCount = savedCountOf(p);
  const intro = sections.length
    ? "Written from what you have told Iris. It updates as you chat."
    : "Iris has not learned enough about you yet. It learns as you chat.";
  return { headline: name || "You", intro, sections, savedCount };
}
