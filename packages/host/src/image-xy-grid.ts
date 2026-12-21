export interface XyGridSpec {
  basePrompt: string;
  xAxis: { key: "cfg" | "steps" | "sampler" | "model"; values: Array<string | number> };
  yAxis?: { key: "cfg" | "steps" | "sampler" | "model"; values: Array<string | number> };
  seed?: number;
}

export interface XyGridCell {
  x: string | number;
  y?: string | number;
  prompt: string;
  cfg?: number;
  steps?: number;
  sampler?: string;
  model?: string;
  seed?: number;
}

/** Generate a deterministic X/Y parameter sweep matrix (CFG x Steps x Sampler x Model) (E-043). */
export function buildXyGridJobs(spec: XyGridSpec): XyGridCell[] {
  const cells: XyGridCell[] = [];
  const xs = spec.xAxis.values.slice(0, 6);
  const ys = spec.yAxis?.values.slice(0, 6) ?? [undefined];
  for (const y of ys) {
    for (const x of xs) {
      const cell: XyGridCell = {
        x,
        ...(y !== undefined ? { y } : {}),
        prompt: spec.basePrompt,
        ...(spec.seed !== undefined ? { seed: spec.seed } : {}),
      };
      const apply = (k: XyGridSpec["xAxis"]["key"], v: string | number) => {
        if (k === "cfg") cell.cfg = Number(v);
        else if (k === "steps") cell.steps = Number(v);
        else if (k === "sampler") cell.sampler = String(v);
        else if (k === "model") cell.model = String(v);
      };
      apply(spec.xAxis.key, x);
      if (spec.yAxis && y !== undefined) apply(spec.yAxis.key, y);
      cells.push(cell);
    }
  }
  return cells;
}
