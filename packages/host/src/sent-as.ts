import { SECTION_HEADINGS, type ShapeRecord } from "./prompt-shape/shape.js";

/** The live-feed step that shows the text the model was sent, when shaping changed the user's text. */
export type SentAsStep = { kind: "sent"; text: string; labels: string[]; at: number };

/** The "Sent as" step for a route, or null when shaping left the user's text as typed. */
export function sentAsStep(
  route: { sentText: string; shape: ShapeRecord },
  at: number,
): SentAsStep | null {
  if (!route.shape.changed) return null;
  return {
    kind: "sent",
    text: route.sentText,
    labels: route.shape.added.map((key) => SECTION_HEADINGS[key]),
    at,
  };
}
