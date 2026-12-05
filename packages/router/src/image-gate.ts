import type { EngineInfo, ImageContentMode, ImageOp } from "@iris/protocol";

export type PromptCheck =
  { blocked: false } | { blocked: true; rule: "minors" | "real-person"; reason: string };

// These read the prompt only. They cannot see a finished image or judge an uploaded photo (spec, Assumptions).
const SEXUAL =
  /\b(nude|naked|nsfw|explicit|porn\w*|sex(ual|y)?|erotic\w*|topless|undressed|lingerie|fetish|genitals?|orgy)\b/i;
const MINOR =
  /\b(child|children|kid|kids|minor|underage|under-age|toddler|infant|preteen|pre-teen|teen|teens|teenager|loli\w*|shota|schoolgirl|schoolboy|(?:[1-9]|1[0-7])[- ]?(?:years?|yrs?)[- ]?old)\b/i;
const NAMED_PERSON = /\b(?:of|with|featuring|as)\s+(?:the\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z']+)+/;
const DECEPTIVE =
  /\b(deepfake|face[- ]?swap|fake (?:photo|image|screenshot|news|video)|forged|fabricated (?:photo|image))\b/i;
const PUBLIC_FIGURE =
  /\b(president|prime minister|senator|politician|celebrity|actor|actress|mayor|governor|king|queen)\b/i;

/** Hard blocks that hold in every mode. A blocked prompt is not sent anywhere and not retried elsewhere. */
export function checkImagePrompt(prompt: string): PromptCheck {
  if (SEXUAL.test(prompt) && MINOR.test(prompt)) {
    return {
      blocked: true,
      rule: "minors",
      reason: "Sexual content involving minors is never made.",
    };
  }
  if (SEXUAL.test(prompt) && NAMED_PERSON.test(prompt)) {
    return {
      blocked: true,
      rule: "real-person",
      reason: "Sexual images of real, identifiable people are never made.",
    };
  }
  if (DECEPTIVE.test(prompt) && (NAMED_PERSON.test(prompt) || PUBLIC_FIGURE.test(prompt))) {
    return {
      blocked: true,
      rule: "real-person",
      reason: "Deceptive images of real, identifiable people are never made.",
    };
  }
  return { blocked: false };
}

/** Safe is allowed everywhere. Unrestricted needs the engine to list it, and a cloud engine also needs the user's mark. */
export function engineAllowsMode(engine: EngineInfo, mode: ImageContentMode): boolean {
  if (mode === "safe") return engine.contentModes.includes("safe");
  if (!engine.contentModes.includes("unrestricted")) return false;
  return engine.kind === "local" || engine.userMarkedUnrestricted;
}

export type GateNeeds = {
  mode: ImageContentMode;
  op: ImageOp;
  /** Mode the input image was made in. An Unrestricted image never reaches a Safe-only engine. */
  inputMode?: ImageContentMode;
};

/** Engines allowed for this job. There is no fallback to another mode: a Safe refusal never reroutes to Unrestricted. */
export function gateEngines(engines: EngineInfo[], needs: GateNeeds): EngineInfo[] {
  return engines.filter(
    (e) =>
      e.ops.includes(needs.op) &&
      engineAllowsMode(e, needs.mode) &&
      (needs.inputMode !== "unrestricted" || engineAllowsMode(e, "unrestricted")),
  );
}
