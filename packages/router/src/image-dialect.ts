import type { ImageDialect, ImageSize } from "@iris/protocol";

export type PromptTerm = { text: string; weight: number };
export type ParsedImagePrompt = {
  terms: PromptTerm[];
  avoid: string[];
  aspect?: { w: number; h: number };
  size?: ImageSize;
  seed?: number;
};

/** Reads a prompt once into parts. Rules only: no model call, no added content. */
export function parseImagePrompt(raw: string): ParsedImagePrompt {
  let text = raw;
  const out: ParsedImagePrompt = { terms: [], avoid: [] };
  const take = (re: RegExp, fn: (m: RegExpExecArray) => void): void => {
    const m = re.exec(text);
    if (m) {
      fn(m);
      text = text.replace(re, " ");
    }
  };
  take(/--seed\s+(\d+)/i, (m) => (out.seed = Number(m[1])));
  take(/--ar\s+(\d+):(\d+)/i, (m) => (out.aspect = { w: Number(m[1]), h: Number(m[2]) }));
  take(
    /\b(\d{2,4})x(\d{2,4})\b/i,
    (m) => (out.size = { width: Number(m[1]), height: Number(m[2]) }),
  );
  // Flags are gone by now, so "--no" runs to the end of the prompt and "without" to the next comma.
  for (const re of [/--no\s+(.+)$/is, /\bwithout\s+([^,]+)/i]) {
    take(re, (m) =>
      out.avoid.push(
        ...m[1]!
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    );
  }
  out.terms = text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const w = /^\((.+):(\d+(?:\.\d+)?)\)$/.exec(s);
      return w ? { text: w[1]!.trim(), weight: Number(w[2]) } : { text: s, weight: 1 };
    });
  return out;
}

/** The allowed size nearest in shape first, then in area. */
export function snapSize(want: ImageSize, allowed: ImageSize[]): ImageSize {
  const ratio = want.width / want.height;
  const area = want.width * want.height;
  const score = (s: ImageSize): number =>
    Math.abs(Math.log(s.width / s.height / ratio)) * 10 +
    Math.abs(Math.log((s.width * s.height) / area));
  return [...allowed].sort((a, b) => score(a) - score(b))[0]!;
}

export type DialectTarget = {
  dialect: ImageDialect;
  supportsNegative: boolean;
  sizes: ImageSize[];
  requested?: ImageSize;
};

export type TranslatedPrompt = {
  /** The exact text sent. Shown to the user as "Sent as". */
  prompt: string;
  negativePrompt?: string;
  size: ImageSize;
  seed?: number;
  notes: string[];
};

export function translatePrompt(raw: string, target: DialectTarget): TranslatedPrompt {
  const parsed = parseImagePrompt(raw);
  const notes: string[] = [];
  const weighted = parsed.terms.some((t) => t.weight !== 1);
  let prompt: string;
  if (target.dialect === "tags") {
    prompt = parsed.terms
      .map((t) => (t.weight !== 1 ? `(${t.text}:${t.weight})` : t.text))
      .join(", ");
  } else {
    prompt = parsed.terms.map((t) => t.text).join(", ");
    if (weighted) notes.push("This engine ignores weights, so they were dropped.");
  }
  let negativePrompt: string | undefined;
  if (parsed.avoid.length > 0) {
    const avoid = parsed.avoid.join(", ");
    if (target.supportsNegative && target.dialect === "tags") negativePrompt = avoid;
    else {
      prompt = `${prompt}. Avoid: ${avoid}.`;
      notes.push("This engine has no negative prompt, so it was added to the text.");
    }
  }
  const want = parsed.size ?? target.requested ?? aspectSize(parsed.aspect, target.sizes);
  return {
    prompt,
    ...(negativePrompt ? { negativePrompt } : {}),
    size: snapSize(want, target.sizes),
    ...(parsed.seed !== undefined ? { seed: parsed.seed } : {}),
    notes,
  };
}

function aspectSize(aspect: ParsedImagePrompt["aspect"], sizes: ImageSize[]): ImageSize {
  const biggest = [...sizes].sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
  if (!aspect) return biggest;
  const area = biggest.width * biggest.height;
  const w = Math.sqrt((area * aspect.w) / aspect.h);
  return { width: Math.round(w), height: Math.round((w * aspect.h) / aspect.w) };
}
