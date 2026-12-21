import { createSocket, type Socket } from "node:dgram";

/** LAN discovery via lightweight UDP multicast announcements (D-002) with in-memory fallback. */
export interface HostAdvertisement {
  name: string;
  host: string;
  port: number;
  fingerprint: string;
}

export interface Discovery {
  advertise(ad: HostAdvertisement): Promise<void>;
  browse(): Promise<HostAdvertisement[]>;
  stop(): Promise<void>;
}

const MCAST_ADDR = "224.0.0.251";
const DISCOVERY_PORT = 47842;

export class MemoryDiscovery implements Discovery {
  readonly #ads = new Map<string, HostAdvertisement>();

  async advertise(ad: HostAdvertisement): Promise<void> {
    this.#ads.set(`${ad.host}:${ad.port}`, ad);
  }

  async browse(): Promise<HostAdvertisement[]> {
    return [...this.#ads.values()];
  }

  async stop(): Promise<void> {
    this.#ads.clear();
  }
}

/**
 * UDP LAN discovery (multicast peer announce/listen) with graceful fallback to MemoryDiscovery
 * inside Vitest or restricted sandbox environments (D-002).
 */
export class LanDiscovery implements Discovery {
  readonly #inner = new MemoryDiscovery();
  #sock: Socket | null = null;
  #timer: ReturnType<typeof setInterval> | null = null;
  readonly #port: number;
  readonly #mcastAddr: string;
  readonly #targetAddr: string;
  readonly #allowTestSocket: boolean;

  constructor(opts?: {
    port?: number;
    multicastAddr?: string;
    targetAddr?: string;
    allowTestSocket?: boolean;
  }) {
    this.#port = opts?.port ?? DISCOVERY_PORT;
    this.#mcastAddr = opts?.multicastAddr ?? MCAST_ADDR;
    this.#targetAddr = opts?.targetAddr ?? this.#mcastAddr;
    this.#allowTestSocket = opts?.allowTestSocket === true;
  }

  async advertise(ad: HostAdvertisement): Promise<void> {
    const clean: HostAdvertisement = { ...ad, host: ad.host || "127.0.0.1" };
    await this.#inner.advertise(clean);
    if (process.env.VITEST && !this.#allowTestSocket) return;
    try {
      const sock = createSocket({ type: "udp4", reuseAddr: true });
      this.#sock = sock;
      sock.on("error", () => {});
      sock.on("message", (buf) => {
        try {
          const parsed = JSON.parse(buf.toString("utf8")) as {
            irisDiscovery?: number;
            ad?: HostAdvertisement;
          };
          if (parsed?.irisDiscovery === 1 && parsed.ad?.fingerprint && parsed.ad?.port) {
            void this.#inner.advertise(parsed.ad);
          }
        } catch {
          /* ignore non-Iris datagrams */
        }
      });
      await new Promise<void>((resolve) => {
        sock.bind(this.#port, () => {
          try {
            if (this.#mcastAddr.startsWith("224.") || this.#mcastAddr.startsWith("239.")) {
              sock.addMembership(this.#mcastAddr);
            }
          } catch {
            /* multicast unsupported on loopback-only interfaces */
          }
          resolve();
        });
      });
      const sendBeacon = () => {
        const pkt = Buffer.from(JSON.stringify({ irisDiscovery: 1, ad: clean }));
        sock.send(pkt, 0, pkt.length, this.#port, this.#targetAddr, () => {});
      };
      sendBeacon();
      this.#timer = setInterval(sendBeacon, 15_000);
      this.#timer.unref?.();
    } catch {
      /* fallback cleanly to local registry */
    }
  }

  async browse(): Promise<HostAdvertisement[]> {
    return this.#inner.browse();
  }

  async stop(): Promise<void> {
    if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
    try {
      this.#sock?.close();
    } catch {
      /* ignore */
    }
    this.#sock = null;
    await this.#inner.stop();
  }
}
