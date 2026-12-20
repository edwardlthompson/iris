import { z } from "zod";

/** Last-read epoch-ms timestamp per thread key (`chat:<id>`, `bot:<id>`, `live:stream`). */
export const ReadStateSchema = z.record(z.string().min(1).max(200), z.number().int().nonnegative());

export type ReadState = z.infer<typeof ReadStateSchema>;

/** Client-to-host sealed message advancing `lastReadAt` for one thread (last-write-wins by max timestamp). */
export const ReadMarkSchema = z.object({
  type: z.literal("read_mark"),
  threadKey: z.string().min(1).max(200),
  lastReadAt: z.number().int().nonnegative(),
});

export type ReadMark = z.infer<typeof ReadMarkSchema>;

/** Host-to-client broadcast carrying the merged read-state map for all paired devices. */
export const ReadStateMsgSchema = z.object({
  type: z.literal("read_state"),
  state: ReadStateSchema,
});

export type ReadStateMsg = z.infer<typeof ReadStateMsgSchema>;
