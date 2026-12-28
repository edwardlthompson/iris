import { z } from "zod";
import { OPENUI_COMPONENT_NAMES } from "./library.js";

/**
 * Versioned OpenUI v2 opt-in extensions & AG-UI event envelope helper (INSP-27).
 * Keeps v1's 8-component list & drift test intact while enabling LineChart, Tabs, Metric, Badge, Image.
 */

export const OPENUI_V2_EXTENSION_SPECS = [
  {
    name: "LineChart",
    props: z.object({
      title: z.string().optional(),
      labels: z.array(z.string()),
      values: z.array(z.number()),
    }),
  },
  {
    name: "Tabs",
    props: z.object({
      items: z.array(z.object({ label: z.string(), content: z.unknown() })),
    }),
  },
  {
    name: "Metric",
    props: z.object({
      label: z.string(),
      value: z.string(),
      delta: z.string().optional(),
    }),
  },
  {
    name: "Badge",
    props: z.object({
      label: z.string(),
      tone: z.enum(["info", "ok", "warn", "error"]).default("info"),
    }),
  },
  {
    name: "Image",
    props: z.object({
      src: z.string(),
      alt: z.string(),
    }),
  },
] as const;

export const OPENUI_V2_COMPONENT_NAMES = [
  ...OPENUI_COMPONENT_NAMES,
  ...OPENUI_V2_EXTENSION_SPECS.map((s) => s.name),
] as const;

export type AgUiEventEnvelope = {
  protocol: "ag-ui/1";
  type:
    | "RUN_STARTED"
    | "TEXT_MESSAGE_CONTENT"
    | "TOOL_CALL_START"
    | "TOOL_CALL_END"
    | "STATE_DELTA"
    | "RUN_FINISHED";
  runId: string;
  ts: number;
  payload: Record<string, unknown>;
};

export function toAgUiEventEnvelope(
  type: AgUiEventEnvelope["type"],
  runId: string,
  payload: Record<string, unknown>,
  now = Date.now(),
): AgUiEventEnvelope {
  return { protocol: "ag-ui/1", type, runId, ts: now, payload };
}
