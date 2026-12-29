import { OUTPUT_NODE, type ComfySocket, type ComfySocketFactory } from "./comfyui.js";
import type { FetchLike } from "./http.js";

/** One message ComfyUI sends on its live feed: a JSON text message, or a binary frame. */
export type FeedMessage = string | ArrayBuffer;

/** Ends the live feed the way a dropped connection does. */
export const DROP = Symbol("drop");

/** A step of a fake run: a message to send, or the feed dropping. */
export type FeedStep = FeedMessage | typeof DROP;

/** The PNG the fake ComfyUI sends as its picture: the PNG signature, then a few bytes. */
export const PNG_PICTURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);

/** The JSON message ComfyUI sends when a node starts (its id), or when the whole prompt finishes (null). */
export function executing(node: string | null, promptId: string): string {
  return JSON.stringify({ type: "executing", data: { node, prompt_id: promptId } });
}

/** A progress message: the sampler reached a step of its total, while a node ran. */
export function progress(value: number, max: number, promptId: string, node: string): string {
  return JSON.stringify({ type: "progress", data: { value, max, prompt_id: promptId, node } });
}

/** An execution_error message, as ComfyUI sends it when a node fails. */
export function executionError(promptId: string, detail: Record<string, unknown>): string {
  return JSON.stringify({ type: "execution_error", data: { prompt_id: promptId, ...detail } });
}

/**
 * A binary frame the way ComfyUI sends a picture: a 4-byte event (1, a preview image), a 4-byte format code (2 for
 * PNG, 1 for JPEG), then the picture's bytes.
 */
export function pictureFrame(picture: Uint8Array, format = 2): ArrayBuffer {
  const frame = new Uint8Array(8 + picture.length);
  const view = new DataView(frame.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, format);
  frame.set(picture, 8);
  return frame.buffer;
}

/** The messages a run that finishes with one picture sends its client. */
export function finishedRun(promptId: string, picture: Uint8Array = PNG_PICTURE): FeedMessage[] {
  return [
    executing("5", promptId),
    executing(OUTPUT_NODE, promptId),
    pictureFrame(picture),
    executing(null, promptId),
  ];
}

export type FakeComfy = FetchLike & {
  /** The live feed factory: pass it to the engine as its webSocket option. */
  webSocket: ComfySocketFactory;
  /** What happened, in order: "open", "prompt" and "close", each with its client id. */
  events: string[];
};

export type LiveFeedFakeOptions = {
  /** The messages a queued prompt sends its client. Defaults to finishedRun. */
  messagesFor?: (promptId: string) => FeedStep[];
  /** When false, the live feed refuses to open. */
  opens?: boolean;
  /** When false, ComfyUI has no SaveImageWebsocket node. */
  saveNode?: boolean;
};

class FakeSocket implements ComfySocket {
  binaryType = "blob";
  onopen: ((ev?: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev?: unknown) => void) | null = null;
  onclose: ((ev?: unknown) => void) | null = null;
  readonly clientId: string;
  private readonly events: string[];

  constructor(clientId: string, events: string[]) {
    this.clientId = clientId;
    this.events = events;
  }

  close(): void {
    this.events.push(`close ${this.clientId}`);
    queueMicrotask(() => this.onclose?.({}));
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function deliver(socket: FakeSocket | undefined, step: FeedStep): void {
  if (!socket) return;
  if (step === DROP) {
    socket.onclose?.({});
    return;
  }
  socket.onmessage?.({ data: step });
}

/**
 * A fake ComfyUI for one test. Its fetch answers what `inner` answers, except the two routes the live feed needs: the
 * SaveImageWebsocket node and the prompt. Each prompt it accepts is answered on the live feed of the client that queued
 * it, with the messages `messagesFor` gives.
 */
export function liveFeedFake(inner: FetchLike, options: LiveFeedFakeOptions = {}): FakeComfy {
  const sockets = new Map<string, FakeSocket>();
  const events: string[] = [];
  const messagesFor = options.messagesFor ?? finishedRun;
  const webSocket: ComfySocketFactory = (url) => {
    const clientId = new URL(url).searchParams.get("clientId") ?? "";
    const socket = new FakeSocket(clientId, events);
    sockets.set(clientId, socket);
    queueMicrotask(() => {
      if (options.opens === false) {
        socket.onerror?.({});
        return;
      }
      events.push(`open ${clientId}`);
      socket.onopen?.({});
    });
    return socket;
  };
  const fake = (async (url: string, init?: RequestInit) => {
    if (url.endsWith("/object_info/SaveImageWebsocket")) {
      return options.saveNode === false
        ? new Response("{}", { status: 404 })
        : json({ SaveImageWebsocket: {} });
    }
    if (url.endsWith("/prompt") && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as { client_id?: string };
      const clientId = body.client_id ?? "";
      events.push(`prompt ${clientId}`);
      const res = await inner(url, init);
      if (res.ok && clientId) {
        const { prompt_id: promptId } = (await res.clone().json()) as { prompt_id: string };
        const socket = sockets.get(clientId);
        setTimeout(() => {
          for (const step of messagesFor(promptId)) deliver(socket, step);
        }, 0);
      }
      return res;
    }
    return inner(url, init);
  }) as FakeComfy;
  fake.webSocket = webSocket;
  fake.events = events;
  return fake;
}
