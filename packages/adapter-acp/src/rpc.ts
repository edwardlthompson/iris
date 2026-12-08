import { EventEmitter } from "node:events";
import type { Readable, Writable } from "node:stream";
import { AcpRpcError } from "./quota.js";

export type JsonRpcId = string | number;

export type JsonRpcMessage = {
  jsonrpc: "2.0";
  id?: JsonRpcId | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
};

/**
 * Newline-delimited JSON-RPC 2.0 over a duplex pair (stdio).
 * A request times out when `timeoutsMs[method]` is set. Any stream error rejects every pending request.
 */
export class NdjsonRpc extends EventEmitter {
  private readonly pending = new Map<JsonRpcId, Pending>();
  private nextId = 1;
  private buffer = "";
  private closed = false;

  constructor(
    private readonly input: Writable,
    private readonly output: Readable,
    private readonly timeoutsMs: Record<string, number> = {},
  ) {
    super();
    this.output.setEncoding("utf8");
    this.output.on("data", (chunk: string) => this.onData(chunk));
    this.output.on("end", () => this.fail(new Error("stdio closed")));
    this.output.on("error", (err: Error) => this.fail(err));
    this.input.on("error", (err: Error) => this.fail(err));
  }

  request(
    method: string,
    params?: unknown,
    timeoutMs: number | undefined = this.timeoutsMs[method],
  ): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const settle = () => {
        if (timer) clearTimeout(timer);
        this.pending.delete(id);
      };
      this.pending.set(id, {
        resolve: (value) => {
          settle();
          resolve(value);
        },
        reject: (err) => {
          settle();
          reject(err);
        },
      });
      if (timeoutMs) {
        timer = setTimeout(() => {
          this.pending.get(id)?.reject(new Error(`${method} timed out after ${timeoutMs} ms`));
        }, timeoutMs);
      }
      this.write({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params?: unknown): void {
    this.write({ jsonrpc: "2.0", method, params });
  }

  respond(id: JsonRpcId, result: unknown): void {
    this.write({ jsonrpc: "2.0", id, result });
  }

  respondError(id: JsonRpcId, code: number, message: string, data?: unknown): void {
    this.write({
      jsonrpc: "2.0",
      id,
      error: data === undefined ? { code, message } : { code, message, data },
    });
  }

  close(): void {
    this.fail(new Error("rpc closed"));
  }

  private write(msg: JsonRpcMessage): void {
    if (this.closed) return;
    this.input.write(`${JSON.stringify(msg)}\n`);
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!line) continue;
      let msg: JsonRpcMessage;
      try {
        msg = JSON.parse(line) as JsonRpcMessage;
      } catch {
        continue;
      }
      this.dispatch(msg);
    }
  }

  private dispatch(msg: JsonRpcMessage): void {
    if (msg.id !== undefined && msg.id !== null && (msg.result !== undefined || msg.error)) {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      if (msg.error) {
        pending.reject(new AcpRpcError(msg.error.code, msg.error.message, msg.error.data));
      } else {
        pending.resolve(msg.result);
      }
      return;
    }
    if (msg.method) {
      this.emit("message", msg);
    }
  }

  private fail(err: Error): void {
    this.closed = true;
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const p of waiting) p.reject(err);
  }
}
