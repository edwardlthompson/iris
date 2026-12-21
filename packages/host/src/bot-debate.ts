/**
 * Autonomous multi-turn bot debate, round-robin & consensus orchestration loop (B-032, #122).
 */
export type GroupCollabMode = "mention" | "round_robin" | "debate" | "consensus";

export interface DebateBotRef {
  id: string;
  name: string;
}

export interface DebateTurn {
  round: number;
  botId: string;
  botName: string;
  stance: "pro" | "con" | "peer" | "synthesis";
  text: string;
}

export async function runMultiBotDebate(opts: {
  topic: string;
  bots: DebateBotRef[];
  mode: GroupCollabMode;
  rounds?: number;
  runTurn: (bot: DebateBotRef, prompt: string, stance: DebateTurn["stance"]) => Promise<string>;
}): Promise<{ turns: DebateTurn[]; consensus?: string }> {
  const bots = opts.bots.filter((b) => b.id && b.name);
  if (bots.length === 0) return { turns: [] };
  const rounds = Math.min(4, Math.max(1, opts.rounds ?? (opts.mode === "debate" ? 2 : 1)));
  const turns: DebateTurn[] = [];
  const transcript = (): string =>
    turns.map((t) => `[R${t.round} ${t.botName} (${t.stance})]: ${t.text}`).join("\n\n");

  for (let r = 1; r <= rounds; r += 1) {
    for (let i = 0; i < bots.length; i += 1) {
      const bot = bots[i]!;
      const stance: DebateTurn["stance"] =
        opts.mode === "debate" ? (i % 2 === 0 ? "pro" : "con") : "peer";
      const prior = transcript();
      const instruction =
        opts.mode === "debate"
          ? `Round ${r} debate on "${opts.topic}". Argue the ${stance.toUpperCase()} position concisely and respond directly to prior points.`
          : `Round ${r} collaborative reply on "${opts.topic}". Build on prior bots without repeating them.`;
      const prompt = prior ? `${instruction}\n\nTranscript so far:\n${prior}` : instruction;
      const text = (await opts.runTurn(bot, prompt, stance)).trim();
      turns.push({ round: r, botId: bot.id, botName: bot.name, stance, text });
    }
  }

  if (opts.mode === "consensus" || opts.mode === "debate") {
    const synthBot = bots[0]!;
    const synthPrompt =
      `Synthesize the final balanced consensus for "${opts.topic}" from the debate below:\n\n` +
      transcript();
    const consensus = (await opts.runTurn(synthBot, synthPrompt, "synthesis")).trim();
    turns.push({
      round: rounds + 1,
      botId: synthBot.id,
      botName: synthBot.name,
      stance: "synthesis",
      text: consensus,
    });
    return { turns, consensus };
  }
  return { turns };
}
