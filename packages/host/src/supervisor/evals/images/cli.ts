import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { img2imgGraph, txt2imgGraph } from "@iris/pool";
import { FREE_IMAGE_MODELS } from "../../../image-models.js";
import { createGalleryThumbnail } from "../../../image-thumb.js";
import { auditAllImageGraphs, type GraphAuditReport } from "./graph-audit.js";
import { compareImagesMae, measureImageHealth, parsePngInfo } from "./pixel-metrics.js";

const COMFY_BASE = (process.env.COMFY_URL || "http://127.0.0.1:8188").replace(/\/+$/, "");

const DRAWBENCH_PROMPTS = [
  {
    id: "DB01_count",
    prompt: "three red apples sitting on a rustic wooden table, natural daylight",
  },
  { id: "DB02_color", prompt: "a blue ceramic coffee mug next to a bright yellow hardcover book" },
  { id: "DB03_spatial", prompt: "a white fluffy cat sitting on top of a forest green sofa" },
  {
    id: "DB04_text",
    prompt:
      'minimalist clean graphic poster with bold black text "IRIS" centered on white background',
  },
  {
    id: "DB05_photo",
    prompt: "vintage brass compass resting on a folded paper nautical map, crisp macro photo",
  },
] as const;

function queryVramMb(): { used: number; free: number; total: number } | null {
  try {
    const out = execFileSync(
      "nvidia-smi",
      ["--query-gpu=memory.used,memory.free,memory.total", "--format=csv,noheader,nounits"],
      { encoding: "utf8", windowsHide: true, timeout: 4_000 },
    ).trim();
    const [used, free, total] = out.split(",").map((s) => Number(s.trim()));
    if ([used, free, total].every((n) => Number.isFinite(n))) {
      return { used: used!, free: free!, total: total! };
    }
  } catch {
    /* non-NVIDIA */
  }
  return null;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  return (await res.json()) as T;
}

async function freeComfyVram(): Promise<void> {
  await fetch(`${COMFY_BASE}/free`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unload_models: true, free_memory: true }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}

async function runOneGen(
  checkpoint: string,
  prompt: string,
  seed: number,
  size: number,
  steps: number,
): Promise<{ png: Buffer; ms: number; promptId: string }> {
  const t0 = Date.now();
  const graph = txt2imgGraph(
    {
      op: "generate",
      contentMode: "safe",
      prompt,
      width: size,
      height: size,
      count: 1,
      seed,
      steps,
    },
    checkpoint,
  );
  const queued = await fetchJson<{ prompt_id: string }>(`${COMFY_BASE}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: graph }),
  });
  const pid = queued.prompt_id;
  for (let i = 0; i < 180; i += 1) {
    await new Promise((r) => setTimeout(r, 1_000));
    const hist = await fetchJson<
      Record<
        string,
        {
          outputs?: Record<
            string,
            { images?: Array<{ filename: string; subfolder: string; type: string }> }
          >;
          status?: { status_str?: string; messages?: unknown[] };
        }
      >
    >(`${COMFY_BASE}/history/${pid}`);
    const entry = hist[pid];
    if (!entry) continue;
    if (entry.status?.status_str === "error") {
      throw new Error(
        `ComfyUI execution error: ${JSON.stringify(entry.status.messages ?? []).slice(0, 260)}`,
      );
    }
    const img = Object.values(entry.outputs ?? {})
      .flatMap((o) => o.images ?? [])
      .find((x) => x.filename);
    if (img) {
      const qs = new URLSearchParams({
        filename: img.filename,
        subfolder: img.subfolder || "",
        type: img.type || "output",
      });
      const res = await fetch(`${COMFY_BASE}/view?${qs.toString()}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${img.filename}`);
      return { png: Buffer.from(await res.arrayBuffer()), ms: Date.now() - t0, promptId: pid };
    }
  }
  throw new Error(`Timed out waiting for ComfyUI prompt ${pid}`);
}

async function testCancelRecovery(checkpoint: string): Promise<{ ok: boolean; detail: string }> {
  const graph = txt2imgGraph(
    {
      op: "generate",
      contentMode: "safe",
      prompt: "calm misty lake at sunrise",
      width: 512,
      height: 512,
      count: 1,
      seed: 7,
      steps: 20,
    },
    checkpoint,
  );
  const queued = await fetchJson<{ prompt_id: string }>(`${COMFY_BASE}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: graph }),
  });
  await new Promise((r) => setTimeout(r, 800));
  await fetch(`${COMFY_BASE}/interrupt`, { method: "POST", signal: AbortSignal.timeout(5_000) });
  await new Promise((r) => setTimeout(r, 1_500));
  const q = await fetchJson<{ queue_running?: unknown[]; queue_pending?: unknown[] }>(
    `${COMFY_BASE}/queue`,
  );
  const running = q.queue_running?.length ?? 0;
  const pending = q.queue_pending?.length ?? 0;
  return {
    ok: running === 0 && pending === 0,
    detail: `id=${queued.prompt_id} running=${running} pending=${pending}`,
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const quick = argv.includes("--quick");
  const noSoak = argv.includes("--no-soak");
  const jsonMode = argv.includes("--json");
  const steps = quick ? 8 : 12;
  const size = 512;

  const ckptInfo = await fetchJson<{
    CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: [string[]] } } };
  }>(`${COMFY_BASE}/object_info/CheckpointLoaderSimple`);
  const checkpoints = ckptInfo.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? [];
  const checkpoint = checkpoints[0];
  if (!checkpoint) throw new Error("No ComfyUI checkpoint installed on :8188");

  const objectInfo = await fetchJson<Record<string, unknown>>(`${COMFY_BASE}/object_info`);
  const graphAudit: GraphAuditReport = auditAllImageGraphs(checkpoint, objectInfo);

  const tmp = mkdtempSync(join(tmpdir(), "iris-img-qa-"));
  const genResults: Array<{
    id: string;
    ok: boolean;
    ms: number;
    width: number;
    height: number;
    meanLuma: number;
    stdDev: number;
    metaOk: boolean;
    detail: string;
  }> = [];
  const soakVram: Array<{ i: number; ms: number; usedMb: number | null; freeMb: number | null }> =
    [];
  let seedMae: number | null = null;
  let thumbCheck = { ok: false, mime: "", bytes: 0, origBytes: 0, detail: "skipped" };
  let img2imgCheck = { ok: false, ms: 0, detail: "skipped" };
  let cancelCheck = { ok: false, detail: "skipped" };
  let vramBefore: ReturnType<typeof queryVramMb> = null;
  let vramAfterFree: ReturnType<typeof queryVramMb> = null;

  const unlabeled = FREE_IMAGE_MODELS.filter((m) => typeof m.censored !== "boolean").map(
    (m) => m.id,
  );
  const activeMeta = FREE_IMAGE_MODELS.find((m) => m.fileName === checkpoint) ?? null;
  const censorshipAudit = {
    ok: unlabeled.length === 0 && activeMeta !== null,
    totalCatalog: FREE_IMAGE_MODELS.length,
    unlabeled,
    activeCheckpointLabel: activeMeta
      ? activeMeta.censored
        ? "censored"
        : "uncensored"
      : "unknown",
  };

  try {
    vramBefore = queryVramMb();
    const prompts = quick ? DRAWBENCH_PROMPTS.slice(0, 2) : DRAWBENCH_PROMPTS;
    for (let i = 0; i < prompts.length; i += 1) {
      const p = prompts[i]!;
      const r = await runOneGen(checkpoint, p.prompt, 424242 + i, size, steps);
      const fp = join(tmp, `${p.id}.png`);
      writeFileSync(fp, r.png);
      const health = measureImageHealth(fp);
      const info = parsePngInfo(r.png);
      const metaOk = Boolean(info && (info.textChunks.prompt || info.textChunks.workflow));
      genResults.push({
        id: p.id,
        ok: health.ok && metaOk,
        ms: r.ms,
        width: health.width,
        height: health.height,
        meanLuma: health.meanLuma,
        stdDev: health.stdDev,
        metaOk,
        detail: health.error ?? `std=${health.stdDev} mean=${health.meanLuma} meta=${metaOk}`,
      });
    }

    // Seed reproducibility (same prompt + seed twice)
    const sA = await runOneGen(checkpoint, DRAWBENCH_PROMPTS[0]!.prompt, 777777, size, steps);
    const sB = await runOneGen(checkpoint, DRAWBENCH_PROMPTS[0]!.prompt, 777777, size, steps);
    const pA = join(tmp, "seedA.png");
    const pB = join(tmp, "seedB.png");
    writeFileSync(pA, sA.png);
    writeFileSync(pB, sB.png);
    seedMae = compareImagesMae(pA, pB);

    // WEBP gallery thumbnail round-trip (E-042)
    const thumb = await createGalleryThumbnail(sA.png, { maxPx: 320 });
    thumbCheck = {
      ok:
        thumb.mime === "image/webp" &&
        thumb.bytes.length > 16 &&
        thumb.bytes.length < sA.png.length,
      mime: thumb.mime,
      bytes: thumb.bytes.length,
      origBytes: sA.png.length,
      detail: `${thumb.mime} ${thumb.bytes.length}B vs ${sA.png.length}B`,
    };

    // img2img upload -> generate -> download round-trip
    try {
      const tImg = Date.now();
      const form = new FormData();
      form.append(
        "image",
        new Blob([new Uint8Array(sA.png)], { type: "image/png" }),
        "iris-qa-ref.png",
      );
      form.append("overwrite", "true");
      const upRes = await fetch(`${COMFY_BASE}/upload/image`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
      if (!upRes.ok) throw new Error(`upload HTTP ${upRes.status}`);
      const uploaded = (await upRes.json()) as { name: string };
      const g2 = img2imgGraph(
        {
          op: "img2img",
          contentMode: "safe",
          prompt: "three red apples on a wooden table, oil painting style",
          width: size,
          height: size,
          count: 1,
          seed: 777777,
          steps: 8,
          strength: 0.45,
        },
        checkpoint,
        uploaded.name,
      );
      const q2 = await fetchJson<{ prompt_id: string }>(`${COMFY_BASE}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: g2 }),
      });
      let foundPng: Buffer | null = null;
      for (let i = 0; i < 120; i += 1) {
        await new Promise((r) => setTimeout(r, 1_000));
        const hist = await fetchJson<
          Record<
            string,
            {
              outputs?: Record<
                string,
                { images?: Array<{ filename: string; subfolder: string; type: string }> }
              >;
              status?: { status_str?: string; messages?: unknown[] };
            }
          >
        >(`${COMFY_BASE}/history/${q2.prompt_id}`);
        const entry = hist[q2.prompt_id];
        if (!entry) continue;
        if (entry.status?.status_str === "error") {
          throw new Error(
            `img2img error: ${JSON.stringify(entry.status.messages ?? []).slice(0, 180)}`,
          );
        }
        const img = Object.values(entry.outputs ?? {})
          .flatMap((o) => o.images ?? [])
          .find((x) => x.filename);
        if (img) {
          const qs = new URLSearchParams({
            filename: img.filename,
            subfolder: img.subfolder || "",
            type: img.type || "output",
          });
          const res = await fetch(`${COMFY_BASE}/view?${qs.toString()}`, {
            signal: AbortSignal.timeout(15_000),
          });
          if (res.ok) foundPng = Buffer.from(await res.arrayBuffer());
          break;
        }
      }
      if (!foundPng) throw new Error("img2img timed out or produced no image");
      const p2 = join(tmp, "img2img.png");
      writeFileSync(p2, foundPng);
      const h2 = measureImageHealth(p2);
      img2imgCheck = {
        ok: h2.ok,
        ms: Date.now() - tImg,
        detail: h2.error ?? `${h2.width}x${h2.height} std=${h2.stdDev} mean=${h2.meanLuma}`,
      };
    } catch (e) {
      img2imgCheck = {
        ok: false,
        ms: 0,
        detail: e instanceof Error ? e.message.slice(0, 180) : String(e),
      };
    }

    // 10-image sequential VRAM/OOM soak
    if (!quick && !noSoak) {
      for (let i = 1; i <= 10; i += 1) {
        const r = await runOneGen(
          checkpoint,
          `minimal ceramic vase #${i} on linen cloth`,
          9000 + i,
          size,
          6,
        );
        const v = queryVramMb();
        soakVram.push({ i, ms: r.ms, usedMb: v?.used ?? null, freeMb: v?.free ?? null });
      }
    }

    cancelCheck = await testCancelRecovery(checkpoint);
    await freeComfyVram();
    await new Promise((r) => setTimeout(r, 1_000));
    vramAfterFree = queryVramMb();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const soakDriftMb =
    soakVram.length >= 2 &&
    soakVram[0]!.usedMb !== null &&
    soakVram[soakVram.length - 1]!.usedMb !== null
      ? soakVram[soakVram.length - 1]!.usedMb! - soakVram[0]!.usedMb!
      : null;

  const report = {
    checkedAt: new Date().toISOString(),
    checkpoint,
    graphAudit,
    genResults,
    seedMae,
    seedOk: seedMae !== null && seedMae <= 2.5,
    censorshipAudit,
    thumbCheck,
    img2imgCheck,
    soakVram,
    soakDriftMb,
    cancelCheck,
    vramBefore,
    vramAfterFree,
  };

  const home = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(join(home, "bench-reports"), { recursive: true });
  writeFileSync(join(home, "bench-reports", "images-latest.json"), JSON.stringify(report, null, 2));

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`=== IRIS COMFYUI IMAGE QA (${checkpoint}) ===`);
    console.log(
      `Graphs: ${graphAudit.totalGraphs} checked | structuralErrors=${graphAudit.structuralErrors.length} | missingCustomNodes=${graphAudit.missingCustomNodes.length} | coreOk=${graphAudit.coreGraphsOk}`,
    );
    for (const e of graphAudit.structuralErrors)
      console.log(`  [STRUCT_ERR] ${e.graph}: ${e.detail}`);
    for (const m of graphAudit.missingCustomNodes)
      console.log(`  [MISSING_NODE] ${m.graph}: ${m.detail}`);
    for (const g of genResults) {
      console.log(
        `  [${g.ok ? "PASS" : "FAIL"}] ${g.id} [${g.ms}ms] ${g.width}x${g.height} ${g.detail}`,
      );
    }
    console.log(`Seed reproducibility MAE: ${seedMae} (ok=${report.seedOk})`);
    console.log(
      `Censorship labels: ${censorshipAudit.ok ? "PASS" : "FAIL"} (${censorshipAudit.totalCatalog} models, unlabeled=${censorshipAudit.unlabeled.length}, active=${censorshipAudit.activeCheckpointLabel})`,
    );
    console.log(
      `WEBP thumbnail round-trip: ${thumbCheck.ok ? "PASS" : "FAIL"} (${thumbCheck.detail})`,
    );
    console.log(
      `img2img round-trip: ${img2imgCheck.ok ? "PASS" : "FAIL"} [${img2imgCheck.ms}ms] (${img2imgCheck.detail})`,
    );
    console.log(
      `Mid-run /interrupt recovery: ${cancelCheck.ok ? "PASS" : "FAIL"} (${cancelCheck.detail})`,
    );
    if (soakVram.length) {
      console.log(
        `10-image VRAM soak: start=${soakVram[0]?.usedMb}MB -> end=${soakVram[soakVram.length - 1]?.usedMb}MB (drift=${soakDriftMb}MB) | after /free=${vramAfterFree?.used}MB used`,
      );
    }
  }
  const hasErr =
    !graphAudit.coreGraphsOk ||
    !censorshipAudit.ok ||
    !thumbCheck.ok ||
    !img2imgCheck.ok ||
    genResults.some((g) => !g.ok) ||
    !report.seedOk ||
    !cancelCheck.ok;
  if (hasErr) process.exitCode = 1;
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` ||
  process.argv[1]?.endsWith("eval-images-cli.js")
) {
  void main();
}
