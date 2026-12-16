#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { openText, pairReply, sealText, sessionKeyFor } from "../apps/phone/www/secure-channel.js";

const args = process.argv.slice(2);
const arg = (name, def = undefined) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};

const action = arg("action", "ui_snapshot");
const target = arg("target", "desktop");
const selector = arg("selector");
const text = arg("text");
const pair = JSON.parse(readFileSync(join(homedir(), ".iris", "pair-code.json"), "utf8"));
const wsUrl = arg("ws", "ws://127.0.0.1:7842");

const ws = new WebSocket(wsUrl);
ws.binaryType = "arraybuffer";
let nonce = "";
let key = null;

const timer = setTimeout(() => {
  console.error("Timed out waiting for node_action_reply");
  process.exit(1);
}, 12_000);

ws.on("message", (data, isBinary) => {
  if (!isBinary) {
    const msg = JSON.parse(data.toString());
    if (msg.type === "challenge") {
      nonce = msg.nonce;
      ws.send(JSON.stringify(pairReply(msg, { code: String(pair.code) })));
    } else if (msg.type === "paired" && msg.token) {
      key = sessionKeyFor(msg.token, nonce);
      const payload = JSON.stringify({
        type: "node_action",
        id: "cli1",
        action,
        target,
        ...(selector ? { selector } : {}),
        ...(text !== undefined ? { text } : {}),
      });
      ws.send(sealText(key, payload));
    } else if (msg.type === "error") {
      clearTimeout(timer);
      console.error(JSON.stringify(msg));
      ws.close();
      process.exit(1);
    }
    return;
  }
  if (!key) return;
  const plain = openText(key, new Uint8Array(data));
  if (!plain) return;
  const msg = JSON.parse(plain);
  if (msg.type === "node_action_reply") {
    clearTimeout(timer);
    console.log(JSON.stringify(msg, null, 2));
    ws.close();
    process.exit(msg.ok ? 0 : 1);
  }
});
