import { createConnection } from "node:net";

function encodeUtf8String(s: string): Buffer {
  const b = Buffer.from(s, "utf8");
  const len = Buffer.alloc(2);
  len.writeUInt16BE(b.length, 0);
  return Buffer.concat([len, b]);
}

function encodeRemainingLength(len: number): Buffer {
  const bytes: number[] = [];
  let x = len;
  do {
    let encoded = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encoded |= 0x80;
    bytes.push(encoded);
  } while (x > 0);
  return Buffer.from(bytes);
}

/** Build an MQTT v3.1.1 CONNECT packet (zero external dependencies) (B-013). */
export function buildMqttConnectPacket(
  clientId: string,
  username?: string,
  password?: string,
): Buffer {
  const proto = encodeUtf8String("MQTT");
  const level = Buffer.from([0x04]);
  let flags = 0x02; // clean session
  const parts: Buffer[] = [encodeUtf8String(clientId)];
  if (username) {
    flags |= 0x80;
    parts.push(encodeUtf8String(username));
  }
  if (password) {
    flags |= 0x40;
    parts.push(encodeUtf8String(password));
  }
  const keepAlive = Buffer.alloc(2);
  keepAlive.writeUInt16BE(30, 0);
  const body = Buffer.concat([proto, level, Buffer.from([flags]), keepAlive, ...parts]);
  return Buffer.concat([Buffer.from([0x10]), encodeRemainingLength(body.length), body]);
}

/** Build an MQTT v3.1.1 QoS-0 PUBLISH packet (B-013). */
export function buildMqttPublishPacket(topic: string, payload: string): Buffer {
  const body = Buffer.concat([encodeUtf8String(topic), Buffer.from(payload, "utf8")]);
  return Buffer.concat([Buffer.from([0x30]), encodeRemainingLength(body.length), body]);
}

/** Publish a single QoS-0 MQTT message over raw TCP; mutations require `approved: true` (B-013). */
export function publishMqttMessage(opts: {
  host: string;
  port?: number;
  topic: string;
  payload: string;
  username?: string;
  password?: string;
  approved?: boolean;
  timeoutMs?: number;
}): Promise<{ ok: boolean; error?: string }> {
  if (!opts.approved) {
    return Promise.resolve({ ok: false, error: "MQTT publish requires owner approval." });
  }
  const port = opts.port ?? 1883;
  const timeoutMs = opts.timeoutMs ?? 6_000;
  return new Promise((resolve) => {
    const sock = createConnection({ host: opts.host, port });
    let done = false;
    const finish = (res: { ok: boolean; error?: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        sock.end();
        sock.destroy();
      } catch {
        /* ignore */
      }
      resolve(res);
    };
    const timer = setTimeout(
      () => finish({ ok: false, error: "MQTT connection timed out." }),
      timeoutMs,
    );
    sock.once("error", (err) => finish({ ok: false, error: err.message }));
    sock.once("connect", () => {
      sock.write(
        buildMqttConnectPacket(`iris-${Date.now().toString(36)}`, opts.username, opts.password),
      );
    });
    sock.once("data", (chunk) => {
      if (chunk.length >= 4 && chunk[0] === 0x20 && chunk[3] === 0x00) {
        sock.write(buildMqttPublishPacket(opts.topic, opts.payload));
        sock.write(Buffer.from([0xe0, 0x00])); // DISCONNECT
        finish({ ok: true });
      } else {
        finish({ ok: false, error: `MQTT CONNACK rejected (code ${chunk[3] ?? "?"})` });
      }
    });
  });
}
