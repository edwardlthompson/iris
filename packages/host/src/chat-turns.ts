import type { ChatItem } from "@iris/adapter-cursor";

export type TurnSplit = {
  /** What the chat shows: every prompt, plus each turn's final reply. */
  chat: ChatItem[];
  /** What the live stream shows for the turn in progress: tool steps and intermediate narration. */
  stream: ChatItem[];
};

/**
 * Chat keeps prompts and final replies only. Tool steps and narration between them go to the
 * live stream. A turn's final reply is its last assistant message, and it reaches the chat only
 * once the turn is done (not busy), so a half-written reply never appears.
 */
export function splitTurns(items: ChatItem[], busy: boolean): TurnSplit {
  const chat: ChatItem[] = [];
  let turnStart = 0;

  const finalIndex = (from: number, to: number): number => {
    for (let j = to - 1; j >= from; j -= 1) if (items[j]?.k === "assistant") return j;
    return -1;
  };

  for (let i = 0; i <= items.length; i += 1) {
    const boundary = i === items.length || items[i]?.k === "human";
    if (!boundary) continue;
    const closedByPrompt = i < items.length;
    const fin = finalIndex(turnStart, i);
    if (fin >= 0 && (closedByPrompt || !busy)) chat.push(items[fin]!);
    if (closedByPrompt) chat.push(items[i]!);
    turnStart = i + 1;
  }

  // Stream: the open turn (after the last prompt), minus the final reply when it is already in chat.
  const lastPrompt = items.map((it) => it.k).lastIndexOf("human");
  const openFrom = lastPrompt + 1;
  const openFinal = finalIndex(openFrom, items.length);
  const showFinalInChat = openFinal >= 0 && !busy;
  const stream: ChatItem[] = [];
  for (let j = openFrom; j < items.length; j += 1) {
    if (showFinalInChat && j === openFinal) continue;
    if (items[j]?.k === "human") continue;
    stream.push(items[j]!);
  }
  return { chat, stream };
}
