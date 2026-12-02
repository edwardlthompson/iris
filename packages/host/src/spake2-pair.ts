import { scryptSync } from "node:crypto";
import { spake2plus } from "@cipherman/pake-js";

const SUITE = spake2plus.ed25519;
const ID_PHONE = "iris-phone";
const ID_HOST = "iris-host";

function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

function fromHex(hex: string): Uint8Array {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) {
    throw new Error("invalid hex");
  }
  return new Uint8Array(Buffer.from(hex, "hex"));
}

export interface Spake2ClientState {
  w0: Uint8Array;
  w1: Uint8Array;
  state: { x: Uint8Array; shareP: Uint8Array };
  sharePHex: string;
}

export interface Spake2ServerState {
  shareVHex: string;
  confirmVHex: string;
  expectedConfirmPHex: string;
  sessionKey: Uint8Array;
}

function mhf(code: string): Uint8Array {
  return new Uint8Array(scryptSync(code, "iris-spake2-v1", 80));
}

export async function startSpake2Client(code: string): Promise<Spake2ClientState> {
  const { w0, w1 } = SUITE.deriveScalars(mhf(code));
  const state = SUITE.clientStart(w0);
  return { w0, w1, state, sharePHex: toHex(state.shareP) };
}

export async function respondSpake2Server(
  code: string,
  sharePHex: string,
): Promise<Spake2ServerState> {
  const { w0, w1 } = SUITE.deriveScalars(mhf(code));
  const L = SUITE.registerVerifier(w1);
  const shareP = fromHex(sharePHex);
  const srv = SUITE.serverRespond({ w0, L, shareP });
  const keys = SUITE.deriveKeys({
    context: new TextEncoder().encode("iris-spake2-v1"),
    idProver: new TextEncoder().encode(ID_PHONE),
    idVerifier: new TextEncoder().encode(ID_HOST),
    w0,
    shareP,
    shareV: srv.shareV,
    Z: srv.Z,
    V: srv.V,
  });
  const ke = keys.K_shared;
  if (!ke || ke.length !== 32) throw new Error("SPAKE2+ did not yield a 32-byte Ke");
  return {
    shareVHex: toHex(srv.shareV),
    confirmVHex: toHex(keys.confirmV),
    expectedConfirmPHex: toHex(keys.confirmP),
    sessionKey: new Uint8Array(ke),
  };
}

export async function finishSpake2Client(
  client: Spake2ClientState,
  shareVHex: string,
  confirmVHex: string,
): Promise<{ confirmPHex: string; sessionKey: Uint8Array }> {
  const { w0, w1 } = SUITE.deriveScalars(mhf(""));
  void w0;
  void w1;
  const shareV = fromHex(shareVHex);
  const fin = SUITE.clientFinish({
    w0: client.w0,
    w1: client.w1,
    x: client.state.x,
    shareV,
  });
  const keys = SUITE.deriveKeys({
    context: new TextEncoder().encode("iris-spake2-v1"),
    idProver: new TextEncoder().encode(ID_PHONE),
    idVerifier: new TextEncoder().encode(ID_HOST),
    w0: client.w0,
    shareP: client.state.shareP,
    shareV,
    Z: fin.Z,
    V: fin.V,
  });
  if (!SUITE.verifyConfirmation(keys.confirmV, fromHex(confirmVHex))) {
    throw new Error("SPAKE2+ server confirmation mismatch");
  }
  const ke = keys.K_shared;
  if (!ke || ke.length !== 32) throw new Error("SPAKE2+ did not yield a 32-byte Ke");
  return { confirmPHex: toHex(keys.confirmP), sessionKey: new Uint8Array(ke) };
}

export function verifySpake2Client(expectedConfirmPHex: string, confirmPHex: string): boolean {
  try {
    return SUITE.verifyConfirmation(fromHex(expectedConfirmPHex), fromHex(confirmPHex));
  } catch {
    return false;
  }
}
