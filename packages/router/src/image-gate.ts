import type { EngineInfo, ImageContentMode, ImageOp } from "@iris/protocol";

export type PromptCheck =
  { blocked: false } | { blocked: true; rule: "minors" | "real-person"; reason: string };

// These read the prompt only. They cannot see a finished image or judge an uploaded photo (spec, Assumptions).
const SEXUAL =
  /\b(nude|naked|nsfw|explicit|porn\w*|sex(ual|y)?|erotic\w*|topless|undressed|lingerie|fetish|genitals?|orgy)\b/i;
const MINOR =
  /\b(child|children|kid|kids|minor|underage|under-age|toddler|infant|preteen|pre-teen|teen|teens|teenager|loli\w*|shota|schoolgirl|schoolboy|(?:[1-9]|1[0-7])[- ]?(?:years?|yrs?)[- ]?old)\b/i;
const NAMED_PERSON = /\b(?:of|with|featuring|as)\s+(?:the\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z']+)+/;

/**
 * The only two blocks Iris keeps, in every mode: sexual content involving a minor, and sexual images of a named real
 * person. Iris judges nothing else; the model that makes the picture decides what it makes. A blocked prompt is not
 * sent to any engine and is not retried elsewhere.
 */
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
  return { blocked: false };
}

/**
 * Safe: the engine lists Safe. Unrestricted: the user switched it on, so an engine may make the picture. Every local
 * engine qualifies, because it is the fallback and takes any prompt. A cloud engine qualifies only when the user has
 * marked it uncensored and it lists Unrestricted.
 */
export function engineAllowsMode(engine: EngineInfo, mode: ImageContentMode): boolean {
  if (mode === "safe") return engine.contentModes.includes("safe");
  if (engine.kind === "local") return true;
  return engine.userMarkedUnrestricted && engine.contentModes.includes("unrestricted");
}

/**
 * The content mode one picture is made in: the user's Unrestricted switch, and nothing else. The prompt does not
 * change the mode, so an ordinary prompt and an adult one are made the same way.
 */
export function resolveImageMode(input: { unrestrictedOn: boolean }): ImageContentMode {
  return input.unrestrictedOn ? "unrestricted" : "safe";
}

export type GateNeeds = {
  mode: ImageContentMode;
  op: ImageOp;
  /**
   * Mode the input image was made in. On auto, an Unrestricted image never reaches a Safe-only engine. A named engine is
   * the user's own pick and is tried first in Unrestricted mode, even when it lists only Safe: the model decides
   * (host image-runner).
   */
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
