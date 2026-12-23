/**
 * A model's own refusal: the provider's content filter turned the request down, or it flagged the picture it made.
 * Iris does not judge content. It reports the model's answer. In Safe mode that answer is final; in Unrestricted mode
 * the run moves on to the local model.
 */
export class ImageRefusal extends Error {
  readonly refusal = true;

  constructor(message: string) {
    super(message);
    this.name = "ImageRefusal";
  }
}

export function isImageRefusal(err: unknown): err is ImageRefusal {
  return (
    err instanceof ImageRefusal ||
    (typeof err === "object" && err !== null && (err as { refusal?: unknown }).refusal === true)
  );
}

/** Wording a provider uses when its own filter rejects a request. A failure without it is technical, not a refusal. */
const FILTER_WORDS =
  /content[\s_-]*(policy|violation|filter)|moderation|safety[\s_-]*system|rejected as a result|nsfw/i;

/**
 * The refusal for a failed provider answer whose body says its filter turned the request down. Null when the failure
 * is technical (quota, timeout, bad size), so the next engine tries.
 */
export function refusalFromResponse(
  engineId: string,
  status: number,
  body: string,
): ImageRefusal | null {
  if (!FILTER_WORDS.test(body)) return null;
  return new ImageRefusal(`${engineId} answered ${status}: ${body.slice(0, 200)}`);
}
