import { scanOutboundForSecrets } from "./untrusted-guard.js";

/**
 * Clean-room repo digest packer (INSP-26, inspired by `yamadashy/repomix`).
 * Secret-redacts files, estimates token count, skips binary/lock/secret paths, and packs cleanly.
 */

export type DigestFile = { path: string; content: string };

const SKIP_PATH_RE =
  /(?:^|\/)(?:\.env(?:\..*)?|id_rsa.*|\.git\/|node_modules\/|dist\/|target\/|build\/)|(?:\.lock|package-lock\.json|pnpm-lock\.yaml|\.png|\.jpe?g|\.webp|\.wasm|\.gguf|\.safetensors|\.exe|\.apk)$/i;

export function estimateTokens(text: string): number {
  return Math.ceil(String(text || "").length / 4);
}

export function buildRepoDigest(
  files: readonly DigestFile[],
  opts?: { maxChars?: number },
): {
  markdown: string;
  includedFiles: number;
  skippedFiles: number;
  redactedSecrets: number;
  estimatedTokens: number;
} {
  const maxChars = opts?.maxChars ?? 60_000;
  const parts: string[] = [];
  let used = 0;
  let includedFiles = 0;
  let skippedFiles = 0;
  let redactedSecrets = 0;

  for (const f of files) {
    const norm = f.path.replace(/\\/g, "/").replace(/^\.\//, "");
    if (SKIP_PATH_RE.test(norm)) {
      skippedFiles += 1;
      continue;
    }
    const scan = scanOutboundForSecrets(f.content);
    redactedSecrets += scan.matches.length;
    const block = `## ${norm}\n\`\`\`\n${scan.redacted.trim()}\n\`\`\`\n`;
    if (used + block.length > maxChars && parts.length > 0) {
      skippedFiles += 1;
      continue;
    }
    parts.push(block);
    used += block.length;
    includedFiles += 1;
  }
  const markdown = parts.join("\n");
  return {
    markdown,
    includedFiles,
    skippedFiles,
    redactedSecrets,
    estimatedTokens: estimateTokens(markdown),
  };
}
