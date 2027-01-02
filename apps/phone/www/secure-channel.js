// The phone's side of the control channel. It makes the same bytes as packages/relay-core (test/vectors.json).
// WebCrypto is not used: on the LAN the page is plain http, where crypto.subtle does not exist, and WebCrypto has
// no XSalsa20-Poly1305 anyway. The primitives are the vendored @noble builds in ./vendor (MIT, see ./vendor/README.md).
import { hkdf } from "./vendor/noble-hashes-1.8.0/hkdf.js";
import { hmac } from "./vendor/noble-hashes-1.8.0/hmac.js";
import { sha256 } from "./vendor/noble-hashes-1.8.0/sha2.js";
import { xsalsa20poly1305 } from "./vendor/noble-ciphers-1.3.0/salsa.js";

const AUTH_LABEL = "iris-auth|";
const CONTROL_INFO = "iris-control|v1";
const NONCE_LEN = 24;
const TAG_LEN = 16;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Blinded SPAKE2 pairing initiation helper: never puts the raw 6-digit code in clear text on the wire. */
export function buildSpake2InitPayload(code, saltHex) {
  const blinded = bytesToHex(hmac(sha256, enc.encode(String(code || "").trim()), enc.encode(`iris-spake2|${saltHex}`)));
  return { type: "pair_spake2", salt: saltHex, clientMessage: blinded };
}

/** The phone's answer to a challenge: HMAC-SHA256 keyed with the device token over "iris-auth|" plus the nonce. */
export function proofFor(token, nonceHex) {
  return bytesToHex(hmac(sha256, enc.encode(token), enc.encode(AUTH_LABEL + nonceHex)));
}

/** The session key for one connection: HKDF-SHA256 over the token, salted with the nonce. */
export function sessionKeyFor(token, nonceHex) {
  return hkdf(sha256, enc.encode(token), hexToBytes(nonceHex), enc.encode(CONTROL_INFO), 32);
}

/** Seals with a chosen nonce. Live messages use sealText, which always draws a fresh one. */
export function sealWithNonce(key, nonce, plaintext) {
  if (nonce.length !== NONCE_LEN) throw new Error("nonce must be 24 bytes");
  const ciphertext = xsalsa20poly1305(key, nonce).encrypt(plaintext);
  const out = new Uint8Array(NONCE_LEN + ciphertext.length);
  out.set(nonce, 0);
  out.set(ciphertext, NONCE_LEN);
  return out;
}

/** Seals one control message under the session key. The result is the binary frame to send. */
export function sealText(key, text) {
  const nonce = new Uint8Array(NONCE_LEN);
  crypto.getRandomValues(nonce);
  return sealWithNonce(key, nonce, enc.encode(text));
}

/** Opens a sealed frame. Throws when the key is wrong or any byte was changed. */
export function openText(key, sealed) {
  if (sealed.length < NONCE_LEN + TAG_LEN) throw new Error("sealed frame too short");
  const nonce = sealed.subarray(0, NONCE_LEN);
  return dec.decode(xsalsa20poly1305(key, nonce).decrypt(sealed.subarray(NONCE_LEN)));
}

/**
 * The first message a phone sends after the host's challenge: a proof when it holds a token, otherwise the six-digit
 * code (first pairing, on the LAN only).
 */
export function pairReply(challenge, creds) {
  if (creds.token) return { type: "pair", proof: proofFor(creds.token, challenge.nonce) };
  if (creds.invite) {
    return creds.label
      ? { type: "pair", invite: creds.invite, label: creds.label }
      : { type: "pair", invite: creds.invite };
  }
  // The label names this phone on the PC's Devices page. It is sent only with a code, the first pairing.
  return creds.label ? { type: "pair", code: creds.code, label: creds.label } : { type: "pair", code: creds.code };
}

/**
 * Wraps an open socket once the session has its key. Messages sent through the wrapper go out sealed. Incoming
 * sealed frames are opened and given to the message listeners as text. Plain text that arrives is dropped.
 */
export function secureSocket(socket, key) {
  const listeners = new Set();
  socket.addEventListener("message", (ev) => {
    if (typeof ev.data === "string") return;
    let text;
    try {
      text = openText(key, new Uint8Array(ev.data));
    } catch {
      socket.close(1008, "bad_seal");
      return;
    }
    for (const fn of [...listeners]) fn({ data: text });
  });
  return {
    get readyState() {
      return socket.readyState;
    },
    send(text) {
      socket.send(sealText(key, String(text)));
    },
    close(code, reason) {
      socket.close(code, reason);
    },
    addEventListener(type, fn) {
      if (type === "message") listeners.add(fn);
      else socket.addEventListener(type, fn);
    },
    removeEventListener(type, fn) {
      if (type === "message") listeners.delete(fn);
      else socket.removeEventListener(type, fn);
    },
  };
}

const HEX32 = /^[0-9a-f]{32}$/;

/** The host holds a new phone's request this long for the PC's Allow, and the phone waits this much longer for the answer. */
const APPROVAL_WAIT_MS = 120000;
const PENDING_GRACE_MS = 10000;

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Runs the handshake on an open socket: a challenge, then a proof or a code, then the host's paired reply. Resolves with
 * the sealed socket and the reply, or with { failed: reason } when the phone is not paired. The reason is the host's own
 * word for a refusal ("too_many_pending", "proof_mismatch", "pair_denied", "pair_timeout", "code_used"), or the phone's
 * word for what went wrong: "timeout", "closed", "bad_frame", "bad_challenge" or "bad_reply".
 *
 * A code from a new phone may be held for the PC's Allow. Then the host sends pair_pending, opts.onPending runs once, and
 * the wait becomes the host's window plus a grace period, instead of timeoutMs.
 */
export function pairOver(socket, creds, timeoutMs, opts = {}) {
  return new Promise((resolve) => {
    let nonce = null;
    let key = null;
    let settled = false;
    let pending = false;
    const finish = (paired, reason = "closed") => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Take the handshake listeners off before the session wrapper attaches its own.
      socket.removeEventListener("message", onMessage);
      socket.removeEventListener("close", onClose);
      if (!paired) {
        socket.close();
        resolve({ failed: reason });
        return;
      }
      resolve({ socket: secureSocket(socket, paired.key), msg: paired.msg });
    };
    // A host refusal carries its reason; any other message is the phone's own word for the failure.
    const refusal = (msg, fallback) =>
      msg?.type === "error" && typeof msg.reason === "string" && msg.reason ? msg.reason : fallback;
    const onClose = () => finish(null, "closed");
    const onMessage = (ev) => {
      if (typeof ev.data !== "string") {
        // A sealed frame is only the paired reply to a proof. Before the proof there is no key to open it with.
        if (!key || !creds.token) return finish(null, "bad_frame");
        let msg;
        try {
          msg = JSON.parse(openText(key, new Uint8Array(ev.data)));
        } catch {
          return finish(null, "bad_frame");
        }
        return msg.type === "paired" ? finish({ key, msg }) : finish(null, refusal(msg, "bad_reply"));
      }
      const msg = parseJson(ev.data);
      if (!nonce) {
        if (msg?.type !== "challenge" || !HEX32.test(String(msg.nonce))) {
          return finish(null, refusal(msg, "bad_challenge"));
        }
        nonce = msg.nonce;
        if (creds.token) key = sessionKeyFor(creds.token, nonce);
        socket.send(JSON.stringify(pairReply({ type: "challenge", nonce }, creds)));
        return;
      }
      if (msg?.type === "pair_pending") {
        if (!pending) {
          pending = true;
          clearTimeout(timer);
          const waitMs = Math.min(Number(msg.waitMs) || APPROVAL_WAIT_MS, APPROVAL_WAIT_MS);
          timer = setTimeout(() => finish(null, "timeout"), waitMs + PENDING_GRACE_MS);
          opts.onPending?.();
        }
        return;
      }
      // After the challenge, plain text is only a code pairing's reply, with the new token in it.
      const codePaired =
        msg?.type === "paired" && !creds.token && typeof msg.token === "string" && HEX32.test(msg.token);
      return codePaired
        ? finish({ key: sessionKeyFor(msg.token, nonce), msg })
        : finish(null, refusal(msg, "bad_reply"));
    };
    let timer = setTimeout(() => finish(null, "timeout"), timeoutMs);
    socket.addEventListener("message", onMessage);
    socket.addEventListener("close", onClose);
  });
}

/** The words to show when pairing fails. A busy or slow host and a rejected pairing need different fixes. */
export function pairFailureMessage(reason) {
  if (reason === "too_many_pending") return "The host is busy with other connections. Try again in a few seconds.";
  if (reason === "timeout") return "The host did not answer in time. It may be busy. Try again in a few seconds.";
  if (reason === "code_needs_lan") return "A pairing code works only on the home network, not through the tunnel.";
  if (reason === "pair_denied") return "Your computer declined this phone. Open Devices on the computer to allow it.";
  if (reason === "pair_timeout") return "Your computer did not answer in time. Open Devices on the computer, tap Allow, then try again.";
  if (reason === "code_used") return "That code was already used by another phone. Use the newest code from your computer.";
  if (reason === "code_expired") return "That code has expired. Use the newest code from your computer.";
  if (reason === "code_replaced") return "A newer code replaced that one. Use the newest code from your computer.";
  return "Pairing rejected by host. Check the 6-digit code and host URL.";
}
