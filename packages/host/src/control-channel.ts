import { sealText } from "@iris/relay-core";

/** What a channel needs from a socket: somewhere to put a frame. */
export type FrameSocket = { send(data: string | Uint8Array): void };

/** The session key of each socket that has paired by proof or by code. A socket without one speaks plain JSON. */
const keys = new WeakMap<object, Uint8Array>();

export function setSessionKey(ws: object, key: Uint8Array): void {
  keys.set(ws, key);
}

export function sessionKeyOf(ws: object): Uint8Array | undefined {
  return keys.get(ws);
}

/** Sends one message: sealed as a binary frame when the socket has a session key, plain JSON otherwise. */
export function sendJson(ws: FrameSocket, obj: unknown): void {
  const key = keys.get(ws);
  if (!key) {
    ws.send(JSON.stringify(obj));
    return;
  }
  ws.send(sealText(key, JSON.stringify(obj)));
}
