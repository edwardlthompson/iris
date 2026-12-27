// Pure rules for the local list's Hugging Face builds: which quantized GGUF build of a model exists, how big it is, and
// whether it runs on a 512 GB machine. No network here; scripts/find-local-builds.mjs does the lookups and writes
// local-builds.js. A local model counts only when a 4-bit build exists and fits.

/** The most memory the local list counts on, in GB, and the room a context cache needs on top of the weights. */
export const LOCAL_MAX_GB = 512;
export const LOCAL_CONTEXT_GB = 2;

/** Publishers trusted to publish a model's own quantization, ranked after the model's own organization. */
export const TRUSTED_QUANTIZERS = ["unsloth", "bartowski", "lmstudio-community", "mradermacher", "ggml-org"];

const MULTIPART = /-\d{5}-of-\d{5}(?=\.gguf$)/i;
const DRAFT = /(^|\/)(mtp|dflash)(\/|-|_)/i;
const QUANT = /(UD-)?(IQ[1-4]_[A-Z0-9_]+|Q[1-8]_[A-Z0-9_]+|Q[1-8]_\d|BF16|F16|F32)/i;

/** The quantization a GGUF file is stored at, such as "Q4_K_M" or "UD-Q4_K_XL", or null when its name has none. */
export function quantOf(path) {
  const name = String(path).split("/").pop().replace(MULTIPART, "").replace(/\.gguf$/i, "");
  const m = QUANT.exec(name);
  return m ? m[0] : null;
}

/** True for a 4-bit build: the IQ4 and Q4 families, including Unsloth's dynamic UD-Q4 files. */
export function is4Bit(quant) {
  return /^(UD-)?(IQ4_|Q4_)/i.test(String(quant || ""));
}

/** A speculative-decoding helper (MTP or dflash) stored beside a model. It drafts tokens for the model; it is not the model. */
export function isDraftFile(path) {
  return DRAFT.test(String(path));
}

/**
 * Each quantization's total size across its files, in first-seen order. Projector files (mmproj) and non-GGUF files are
 * left out, and a quantization with a part of unknown size is dropped rather than under-counted.
 */
export function buildGroups(files) {
  const totals = new Map();
  const broken = new Set();
  for (const f of files || []) {
    const path = String(f?.path || "");
    if (!/\.gguf$/i.test(path) || /mmproj/i.test(path) || isDraftFile(path)) continue;
    const quant = quantOf(path);
    if (!quant) continue;
    if (!(f.size > 0)) {
      broken.add(quant);
      continue;
    }
    totals.set(quant, (totals.get(quant) || 0) + f.size);
  }
  return [...totals].filter(([quant]) => !broken.has(quant)).map(([quant, bytes]) => ({ quant, bytes }));
}

/** The smallest 4-bit build in a list of quantizations, or null when none is 4-bit. */
export function smallest4Bit(groups) {
  let best = null;
  for (const g of groups || []) if (is4Bit(g.quant) && (!best || g.bytes < best.bytes)) best = g;
  return best ? { quant: best.quant, bytes: best.bytes } : null;
}

/** A repository's model name, lower case, without the owner, punctuation or the GGUF suffix: "unsloth/GLM-5.4-GGUF" is "glm54". */
export function baseKey(repoId) {
  const name = String(repoId || "").split("/").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
  return name.replace(/gguf$/, "");
}

/**
 * The GGUF repositories for a model, best first: the same model name, from the model's own organization, then a trusted
 * quantizer, then the most downloaded. A variant (uncensored, abliterated, and so on) has another name and is skipped.
 */
export function rankBuilds(modelRepo, candidates) {
  const want = baseKey(modelRepo);
  const owner = String(modelRepo || "").split("/")[0].toLowerCase();
  const rank = (c) => {
    const who = String(c.id).split("/")[0].toLowerCase();
    if (who === owner) return 0;
    return TRUSTED_QUANTIZERS.includes(who) ? 1 : 2;
  };
  return (candidates || [])
    .filter((c) => baseKey(c.id) === want)
    .sort((a, b) => rank(a) - rank(b) || (b.downloads || 0) - (a.downloads || 0));
}

/** The best GGUF repository for a model, or null when no candidate is the same model. */
export function pickBuild(modelRepo, candidates) {
  return rankBuilds(modelRepo, candidates)[0] ?? null;
}

/** True when a build of this many bytes, plus the context cache, fits the machine's memory. */
export function fitsMachine(bytes, { contextGb = LOCAL_CONTEXT_GB, maxGb = LOCAL_MAX_GB } = {}) {
  return bytes / 1e9 + contextGb <= maxGb;
}

/**
 * True when a 4-bit build's size matches the model's parameter count: a 4-bit file runs about half to two-thirds of a
 * byte per parameter. A file far outside that range is a fragment or a mislabelled full-precision file, so the finder
 * tries the next repository. With no parameter count, only a file of at least 2 GB is believed.
 */
export function plausibleBuild(bytes, paramsB) {
  if (!(bytes > 0)) return false;
  if (!(paramsB > 0)) return bytes >= 2e9;
  const perParam = bytes / (paramsB * 1e9);
  return perParam >= 0.35 && perParam <= 0.8;
}

/** The parameter count in billions from a Hugging Face model record's safetensors total, or null when it has none. */
export function paramsFromSafetensors(record) {
  const total = Number(record?.safetensors?.total);
  return total > 0 ? total / 1e9 : null;
}

/**
 * Ollama's answer for a build's tag, from Hugging Face's Ollama manifest endpoint (GET /v2/<repo>/manifests/<quant>).
 * "ollama": Ollama pulls the build by its tag. "sharded": the repo holds only multi-file GGUF, which Ollama does not pull.
 * "no-tag": the quant is not a scheme Ollama knows, or the repo has no such tag. "unknown": any other answer, which is
 * never treated as pullable.
 */
export function pullStatusOf(httpStatus, errorText = "") {
  if (httpStatus === 200) return "ollama";
  if (httpStatus !== 400) return "unknown";
  const text = String(errorText || "").toLowerCase();
  if (text.includes("sharded")) return "sharded";
  if (text.includes("not a valid quantization scheme") || text.includes("not available in the repository")) return "no-tag";
  return "unknown";
}

/** Asks Hugging Face whether Ollama pulls this repo's build by its tag. It only reads the manifest: nothing is downloaded. */
export async function ollamaPullStatus(repo, quant, fetchImpl = fetch) {
  const url = `https://huggingface.co/v2/${repo}/manifests/${encodeURIComponent(quant)}`;
  const res = await fetchImpl(url, { headers: { Accept: "application/vnd.docker.distribution.manifest.v2+json" } });
  const text = res.status === 200 ? "" : await res.text().catch(() => "");
  return pullStatusOf(res.status, text);
}

/** Whether a model's build counts for the local list, and if not, why. */
export function localBuildVerdict(build) {
  if (!build || !(build.bytes > 0)) return { ok: false, reason: "no 4-bit GGUF build on Hugging Face" };
  if (!fitsMachine(build.bytes)) return { ok: false, reason: "4-bit build too big for a 512 GB machine" };
  return { ok: true };
}
