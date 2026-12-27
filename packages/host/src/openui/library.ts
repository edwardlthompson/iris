/**
 * Eight-component OpenUI library specification (S87-18).
 * Strictly limited to Card, Text, Table, BarChart, TaskList, Button, Form, CodeBlock.
 * Refuses any ninth component.
 */
import { z } from "zod";

export const OPENUI_COMPONENT_NAMES = [
  "Card",
  "Text",
  "Table",
  "BarChart",
  "TaskList",
  "Button",
  "Form",
  "CodeBlock",
] as const;

export type OpenUIComponentName = (typeof OPENUI_COMPONENT_NAMES)[number];

export const OPENUI_COMPONENT_SPECS = [
  {
    name: "Card",
    description: "Container card with optional title and child components.",
    signature: "Card(title?: string, children: Component[])",
    props: z.object({
      title: z.string().optional(),
      children: z.array(z.unknown()).default([]),
    }),
  },
  {
    name: "Text",
    description: "Plain prose or heading text.",
    signature: "Text(content: string, tone?: 'body' | 'muted' | 'heading' | 'warn')",
    props: z.object({
      content: z.string(),
      tone: z.enum(["body", "muted", "heading", "warn"]).optional(),
    }),
  },
  {
    name: "Table",
    description: "Structured tabular data with column headers and row cells.",
    signature: "Table(columns: string[], rows: string[][])",
    props: z.object({
      columns: z.array(z.string()),
      rows: z.array(z.array(z.string())),
    }),
  },
  {
    name: "BarChart",
    description: "Simple categorical bar chart.",
    signature: "BarChart(title?: string, labels: string[], values: number[])",
    props: z.object({
      title: z.string().optional(),
      labels: z.array(z.string()),
      values: z.array(z.number()),
    }),
  },
  {
    name: "TaskList",
    description: "Checklist of tasks with status.",
    signature: "TaskList(items: { label: string, done: boolean }[])",
    props: z.object({
      items: z.array(z.object({ label: z.string(), done: z.boolean() })),
    }),
  },
  {
    name: "Button",
    description: "Interactive action button dispatching one of the six Iris verbs.",
    signature: "Button(label: string, verb: string, targetId?: string)",
    props: z.object({
      label: z.string(),
      verb: z.string(),
      targetId: z.string().optional(),
    }),
  },
  {
    name: "Form",
    description: "Validated input form submitting a verb action.",
    signature:
      "Form(title: string, submitLabel: string, verb: string, fields: { name: string, label: string, type?: string }[])",
    props: z.object({
      title: z.string(),
      submitLabel: z.string(),
      verb: z.string(),
      fields: z.array(
        z.object({
          name: z.string(),
          label: z.string(),
          type: z.enum(["text", "number", "date", "checkbox"]).optional(),
        }),
      ),
    }),
  },
  {
    name: "CodeBlock",
    description: "Formatted code block with language label.",
    signature: "CodeBlock(code: string, language?: string)",
    props: z.object({
      code: z.string(),
      language: z.string().optional(),
    }),
  },
] as const;

const ALLOWED_SET = new Set<string>(OPENUI_COMPONENT_NAMES);

/** Refuse any component outside the eight-component Iris library. */
export function assertAllowedOpenUIComponent(name: string): OpenUIComponentName {
  if (!ALLOWED_SET.has(name)) {
    throw new Error(
      `OpenUI component "${name}" is refused. Allowed components (${OPENUI_COMPONENT_NAMES.length}): ${OPENUI_COMPONENT_NAMES.join(", ")}.`,
    );
  }
  return name as OpenUIComponentName;
}

/** Validate a custom library definition array: must contain at most/exact allowed 8 components. */
export function validateLibraryComponentList(names: readonly string[]): OpenUIComponentName[] {
  if (names.length > OPENUI_COMPONENT_NAMES.length) {
    throw new Error(
      `OpenUI library allows at most ${OPENUI_COMPONENT_NAMES.length} components; received ${names.length}.`,
    );
  }
  return names.map(assertAllowedOpenUIComponent);
}
