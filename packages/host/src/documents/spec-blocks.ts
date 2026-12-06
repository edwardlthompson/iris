import { z } from "zod";

/** A table or sheet cell: text, a number, a boolean or empty. */
export const cellSchema = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]);

/** A chart. Values are zero or more, so bars and slices always grow from the baseline. */
export const chartSchema = z.object({
  kind: z.enum(["bar", "line", "pie"]).default("bar"),
  title: z.string().max(200).optional(),
  labels: z.array(z.string().max(120)).min(1).max(60),
  series: z
    .array(
      z.object({
        name: z.string().max(120),
        values: z.array(z.number().min(0)).max(60),
      }),
    )
    .min(1)
    .max(6),
});

export const blockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("heading"),
    text: z.string().min(1).max(300),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  }),
  z.object({ type: z.literal("paragraph"), text: z.string().min(1).max(8000) }),
  z.object({
    type: z.literal("bullets"),
    items: z.array(z.string().max(1000)).min(1).max(200),
  }),
  z.object({
    type: z.literal("table"),
    columns: z.array(z.string().max(200)).min(1).max(30),
    rows: z.array(z.array(cellSchema).max(30)).max(500),
  }),
  z.object({ type: z.literal("chart"), chart: chartSchema }),
]);

export type Cell = z.infer<typeof cellSchema>;
export type ChartSpec = z.infer<typeof chartSchema>;
export type Block = z.infer<typeof blockSchema>;
