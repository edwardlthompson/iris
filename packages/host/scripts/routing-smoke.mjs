#!/usr/bin/env node
/**
 * Routing smoke check. Sends one trivial prompt at each preset (savings, balanced, performance, max) to a
 * running Iris host, in order, and reports which leg and model answered each one. Each run spends a few
 * model tokens, so run it to check routing after a change, not on every test run.
 *
 * Pair with a device token (the host keeps them in ~/.iris/devices.json):
 *   IRIS_DEVICE_TOKEN=<token> node scripts/routing-smoke.mjs
 * or with the six-digit code the host shows:
 *   IRIS_PAIR_CODE=<code> node scripts/routing-smoke.mjs
 * Optional: IRIS_URL (default ws://127.0.0.1:7842) and IRIS_SMOKE_TIMEOUT_S (default 300, per prompt).
 * Exits 0 when every preset got a reply, 1 when one did not, 2 when pairing or the connection fails.
 *
 * It has no unit test: its check is the run itself, against a live host and a live model.
 */

import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";

const PRESETS = ["savings", "balanced", "performance", "max"];
const PROMPT = "Reply with exactly one word: pong. Do not use any tools.";
const URL = process.env.IRIS_URL || "ws://127.0.0.1:7842";
const TIMEOUT_MS = Number(process.env.IRIS_SMOKE_TIMEOUT_S || 300) * 1000;

if (typeof WebSocket !== "function") {
  console.error("This script needs Node 22 or newer, for the built-in WebSocket.");
  process.exit(2);
}

/** The session key, once pairing has set one. Until then the host speaks in plain JSON. */
let sessionKey = null;

/** Opens the socket, and resolves once it is open. Sealed frames arrive as binary, so ask for ArrayBuffers. */
function open(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    ws.addEventListener("open", () => resolve(ws), { once: true });
    ws.addEventListener("error", () => reject(new Error(`could not reach ${url}`)), { once: true });
  });
}

/** Reads one frame: plain text before the session key, a sealed binary frame after it. Null when it is neither. */
function decode(event) {
  try {
    if (typeof event.data === "string") return JSON.parse(event.data);
    if (sessionKey) return JSON.parse(openText(sessionKey, new Uint8Array(event.data)));
  } catch {
    /* a frame that does not open or parse is not an answer */
  }
  return null;
}

/** Sends one control message, sealed once the session key is set. */
function send(ws, msg) {
  ws.send(sessionKey ? sealText(sessionKey, JSON.stringify(msg)) : JSON.stringify(msg));
}

/** Resolves with the first message that `pick` accepts, or rejects after `ms`. */
function nextMessage(ws, pick, ms, what) {
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const msg = decode(event);
      if (!msg) return;
      const hit = pick(msg);
      if (!hit) return;
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      resolve(hit);
    };
    const timer = setTimeout(() => {
      ws.removeEventListener("message", onMessage);
      reject(new Error(`no reply to ${what} within ${Math.round(ms / 1000)} s`));
    }, ms);
    ws.addEventListener("message", onMessage);
  });
}

/** One report row, from the host's answer to one prompt. */
function rowFor(preset, answer, ms) {
  if (answer.type === "error") {
    return {
      preset,
      ok: false,
      leg: "-",
      model: "-",
      ms,
      note: `${answer.reason}: ${answer.detail ?? ""}`,
    };
  }
  const stop = String(answer.stopReason ?? "");
  const ok = !/^(error|timeout|cancelled)/.test(stop) && Boolean(answer.detail);
  return {
    preset,
    ok,
    leg: answer.leg ?? "-",
    model: answer.model ?? "-",
    ms,
    note: ok ? String(answer.detail).replace(/\s+/g, " ").slice(0, 60) : stop || "no reply text",
  };
}

function printReport(rows) {
  console.log("preset       ok   leg           seconds  model · reply");
  for (const r of rows) {
    const seconds = (r.ms / 1000).toFixed(1).padStart(7);
    const verdict = (r.ok ? "yes" : "NO").padEnd(4);
    console.log(
      `${r.preset.padEnd(12)} ${verdict} ${String(r.leg).padEnd(13)} ${seconds}  ${r.model} · ${r.note}`,
    );
  }
}

async function main() {
  const token = process.env.IRIS_DEVICE_TOKEN;
  const code = process.env.IRIS_PAIR_CODE;
  if (!token && !code) {
    console.error("Set IRIS_DEVICE_TOKEN or IRIS_PAIR_CODE first.");
    return 2;
  }
  const ws = await open(URL);
  // The host opens with a challenge. A token answers it with a proof, so the token never crosses the wire.
  const challenge = await nextMessage(
    ws,
    (m) => (m.type === "challenge" ? m : null),
    15_000,
    "the challenge",
  );
  if (token) {
    sessionKey = sessionKeyFor(token, challenge.nonce);
    ws.send(JSON.stringify({ type: "pair", proof: proofFor(token, challenge.nonce) }));
  } else {
    ws.send(JSON.stringify({ type: "pair", code }));
  }
  const paired = await nextMessage(
    ws,
    (m) => (m.type === "paired" || m.type === "error" ? m : null),
    15_000,
    "pairing",
  );
  if (paired.type !== "paired") {
    console.error(`Pairing refused: ${paired.reason}`);
    ws.close();
    return 2;
  }
  // A code pairing gets its token in the plain paired reply, and the session starts after it.
  if (!sessionKey) sessionKey = sessionKeyFor(String(paired.token), challenge.nonce);
  const rows = [];
  for (const preset of PRESETS) {
    const started = Date.now();
    send(ws, { type: "prompt", text: PROMPT, preset, newChat: true });
    try {
      const answer = await nextMessage(
        ws,
        (m) => (m.type === "prompt_result" || m.type === "error" ? m : null),
        TIMEOUT_MS,
        `the ${preset} prompt`,
      );
      rows.push(rowFor(preset, answer, Date.now() - started));
    } catch (err) {
      rows.push({
        preset,
        ok: false,
        leg: "-",
        model: "-",
        ms: Date.now() - started,
        note: err instanceof Error ? err.message : String(err),
      });
    }
  }
  ws.close();
  printReport(rows);
  return rows.every((r) => r.ok) ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  },
);
