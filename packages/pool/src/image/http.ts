import { refusalFromResponse } from "./refusal.js";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export function b64ToBytes(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, "base64"));
}

/** Fetches JSON and turns a non-2xx reply into an error that names the engine and the status. */
export async function getJson<T>(
  f: FetchLike,
  engineId: string,
  url: string,
  init?: RequestInit,
): Promise<T> {
  const res = await f(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw (
      refusalFromResponse(engineId, res.status, text) ??
      new Error(`${engineId} answered ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`)
    );
  }
  return (await res.json()) as T;
}

/** The width and height from a PNG's header, or null when the bytes are not a PNG. Reads the header only. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 24 || !signature.every((b, i) => bytes[i] === b)) return null;
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Health from a cheap GET: 2xx is healthy, anything else (or no answer) is down. */
export async function pingHealth(
  f: FetchLike,
  url: string,
  headers?: Record<string, string>,
): Promise<"healthy" | "down"> {
  try {
    const res = await f(url, {
      ...(headers ? { headers } : {}),
      signal: AbortSignal.timeout(5_000),
    });
    return res.ok ? "healthy" : "down";
  } catch {
    return "down";
  }
}
