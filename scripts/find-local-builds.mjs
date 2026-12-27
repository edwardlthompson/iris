// Finds each open-weight AA model's smallest 4-bit GGUF build on Hugging Face and writes apps/phone/www/local-builds.js.
// Usage: node scripts/find-local-builds.mjs [--export <export.json>]
// Without --export it reads the live LLMBenchmark export. Network: the Hugging Face model API only. Re-run it when the
// local list changes; a model with no key in local-builds.js is not local.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCategoryCards, EXPORT_URL, localHuggingFaceId, localParamsB } from "../apps/phone/www/ladder-build.js";
import {
  buildGroups,
  localBuildVerdict,
  ollamaPullStatus,
  paramsFromSafetensors,
  plausibleBuild,
  rankBuilds,
  smallest4Bit,
  TRUSTED_QUANTIZERS,
} from "../apps/phone/www/local-builds-model.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(root, "apps/phone/www/local-builds.js");
const HF = "https://huggingface.co/api";
const UA = "iris-local-builds/1.0";
const DELAY_MS = 120;
const TODAY = new Date().toLocaleDateString("en-CA");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** A JSON answer, or null for a missing repository. Retries a rate limit or a server error a few times. */
async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    if (res.status === 404) return null;
    if (res.status === 429 || res.status >= 500) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    return res.ok ? res.json() : null;
  }
  return null;
}

async function loadExport() {
  const at = process.argv.indexOf("--export");
  if (at > -1) return JSON.parse(readFileSync(process.argv[at + 1], "utf8")).dataset;
  const res = await fetch(EXPORT_URL, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`export fetch failed: ${res.status}`);
  return (await res.json()).dataset;
}

/** Every GGUF repository that is the same model, best first. A search can miss one, so the owner and trusted quantizers are tried too. */
async function candidatesFor(hf) {
  const owner = hf.split("/")[0];
  const name = hf.split("/").pop();
  const search = (await getJson(`${HF}/models?search=${encodeURIComponent(name)}&filter=gguf&sort=downloads&limit=50`)) || [];
  const found = search.map((m) => ({ id: m.id, downloads: m.downloads || 0 }));
  if (!rankBuilds(hf, found).length) {
    for (const who of [owner, ...TRUSTED_QUANTIZERS]) {
      const body = await getJson(`${HF}/models/${who}/${name}-GGUF`);
      if (body) found.push({ id: body.id, downloads: body.downloads || 0 });
      await sleep(DELAY_MS);
    }
  }
  return rankBuilds(hf, found);
}

function sourceOf(repoId, hf) {
  const who = repoId.split("/")[0].toLowerCase();
  if (who === hf.split("/")[0].toLowerCase()) return "model's own organization";
  return TRUSTED_QUANTIZERS.includes(who) ? "trusted quantizer" : "community quantizer";
}

/** The smallest 4-bit build of the first matching repository that has one, or null with the reason. */
async function bestBuildFor(hf, paramsB) {
  const ranked = (await candidatesFor(hf)).slice(0, 4);
  if (!ranked.length) return { build: null, note: "no GGUF repository of this model" };
  for (const c of ranked) {
    const body = await getJson(`${HF}/models/${c.id}?blobs=true`);
    await sleep(DELAY_MS);
    const files = (body?.siblings || []).map((s) => ({ path: s.rfilename, size: s.size ?? null }));
    // A build counts only when its size matches the model's parameter count; a fragment or a mislabelled file is skipped.
    const best = smallest4Bit(buildGroups(files).filter((g) => plausibleBuild(g.bytes, paramsB)));
    // The size is the build's measured size. The pull status says whether Ollama can pull it by tag, which decides the Install button.
    if (best) {
      const pull = await ollamaPullStatus(c.id, best.quant).catch(() => "unknown");
      await sleep(DELAY_MS);
      return { build: { repo: c.id, quant: best.quant, bytes: best.bytes, source: sourceOf(c.id, hf), pull }, note: "" };
    }
  }
  return { build: null, note: `no plausible 4-bit GGUF build in ${ranked.map((c) => c.id).join(", ")}` };
}

async function main() {
  const ds = await loadExport();
  const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
  const cards = buildCategoryCards(ds, "aa_local", { keepModelId: true, checkBuilds: false, limit: Infinity });
  const hfs = [...new Set(cards.map((c) => localHuggingFaceId(modelsById.get(c.modelId))).filter(Boolean))].sort();
  const paramsById = new Map();
  for (const s of ds.scores || []) if (s.metric === "hf_parameters" && Number(s.value) > 0) paramsById.set(s.modelId, Number(s.value) / 1e9);
  const cardByHf = new Map();
  for (const c of cards) {
    const hf = localHuggingFaceId(modelsById.get(c.modelId));
    if (hf && !cardByHf.has(hf)) cardByHf.set(hf, c);
  }
  console.log(`checking ${hfs.length} open-weight AA models`);
  const results = {};
  const summary = { found: [], tooBig: [], none: [] };
  const noParams = [];
  for (const hf of hfs) {
    const card = cardByHf.get(hf);
    let paramsB = card ? localParamsB(paramsById, card.modelId, card.name) : null;
    // The export has no count for many models; the model's own Hugging Face record usually has one.
    if (!(paramsB > 0)) paramsB = paramsFromSafetensors(await getJson(`${HF}/models/${hf}`));
    await sleep(DELAY_MS);
    if (!(paramsB > 0)) noParams.push(hf);
    const how = paramsB > 0 ? `${paramsB.toFixed(1)}B params` : "no parameter count, 2 GB floor";
    const { build, note } = await bestBuildFor(hf, paramsB);
    results[hf] = build;
    const gb = build ? (build.bytes / 1e9).toFixed(1) : "";
    if (!build) summary.none.push(`${hf}: ${note}`);
    else if (!localBuildVerdict(build).ok) summary.tooBig.push(`${hf}: ${build.repo} ${build.quant} ${gb} GB (${how})`);
    else summary.found.push(`${hf}: ${build.repo} ${build.quant} ${gb} GB (${build.source}; ${how}; pull ${build.pull})`);
  }
  const body = hfs.map((hf) => `  ${JSON.stringify(hf)}: ${results[hf] ? JSON.stringify(results[hf]) : "null"},`);
  const file = [
    `// Generated by scripts/find-local-builds.mjs on ${TODAY}; re-run it when the local list changes. Each key is an`,
    `// open-weight model's Hugging Face repository. Its value is that model's smallest 4-bit GGUF build (repo, quant,`,
    `// bytes, source, pull), or null when no build was found. A model with no key has not been checked yet, so it is not local.`,
    `// pull is "ollama" when Ollama pulls the build by its tag, "sharded" or "no-tag" when it cannot, "unknown" otherwise.`,
    `export const LOCAL_BUILDS_CHECKED = "${TODAY}";`,
    `export const LOCAL_BUILDS = {`,
    ...body,
    `};`,
    ``,
  ].join("\n");
  writeFileSync(OUT, file, "utf8");
  console.log(`\nfound a fitting 4-bit build: ${summary.found.length}`);
  summary.found.forEach((l) => console.log(`  ${l}`));
  console.log(`\n4-bit build too big for 512 GB: ${summary.tooBig.length}`);
  summary.tooBig.forEach((l) => console.log(`  ${l}`));
  console.log(`\nno 4-bit build found: ${summary.none.length}`);
  summary.none.forEach((l) => console.log(`  ${l}`));
  console.log(`\nmodels with no parameter count (the 2 GB floor was used): ${noParams.length}`);
  noParams.forEach((l) => console.log(`  ${l}`));
  console.log(`\nwrote ${OUT}`);
}

await main();
