import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { ImageBenchRowSchema, type ImageBenchRow, type ImageCategory } from "@iris/protocol";

/** Append-only log of measured image runs, one JSON line each. Lives beside the text ledger. */
export class ImageBenchLog {
  private readonly file: string;

  constructor(dir: string) {
    this.file = path.join(dir, "image-bench.ndjson");
  }

  async append(row: ImageBenchRow): Promise<void> {
    const checked = ImageBenchRowSchema.parse(row);
    await mkdir(path.dirname(this.file), { recursive: true });
    await appendFile(this.file, `${JSON.stringify(checked)}\n`, "utf8");
  }

  async read(): Promise<ImageBenchRow[]> {
    const text = await readFile(this.file, "utf8").catch(() => "");
    const rows: ImageBenchRow[] = [];
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed = ImageBenchRowSchema.safeParse(JSON.parse(line));
        if (parsed.success) rows.push(parsed.data);
      } catch {
        /* a damaged line is skipped */
      }
    }
    return rows;
  }
}

export type ImageBenchSummary = {
  engineId: string;
  category: ImageCategory;
  n: number;
  seconds: number;
  costUsd: number;
  /** Mean of the judged rows, or null when none has been judged. */
  quality: number | null;
  qualityN: number;
};

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

export function summarizeImageBench(rows: ImageBenchRow[]): ImageBenchSummary[] {
  const groups = new Map<string, ImageBenchRow[]>();
  for (const r of rows) {
    const key = `${r.engineId}|${r.category}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((g) => {
    const judged = g.flatMap((r) => (r.quality === null ? [] : [r.quality]));
    return {
      engineId: g[0]!.engineId,
      category: g[0]!.category,
      n: g.length,
      seconds: mean(g.map((r) => r.seconds)),
      costUsd: mean(g.map((r) => r.costUsd)),
      quality: judged.length ? mean(judged) : null,
      qualityN: judged.length,
    };
  });
}
