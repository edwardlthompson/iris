/**
 * Transport ladder, in the order a client tries the rungs: the LAN, the Cloudflare quick tunnel, a custom tunnel
 * (IRIS_TUNNEL_WS), then loopback (the USB reverse). There is no Tailscale rung (Sprint 26, row 19).
 */
export type TransportRung = "lan" | "cf-tunnel" | "custom-tunnel" | "loopback";

export const LADDER_ORDER: readonly TransportRung[] = [
  "lan",
  "cf-tunnel",
  "custom-tunnel",
  "loopback",
] as const;

export interface ActiveRung {
  rung: TransportRung;
  rank: number;
  endpoint: string;
  pinned: boolean;
}

export function rankOf(rung: TransportRung): number {
  return LADDER_ORDER.indexOf(rung) + 1;
}

/** First working path wins: the pinned rung when it is offered, else the first offered rung in ladder order. */
export function selectActiveRung(
  available: Partial<Record<TransportRung, string>>,
  pin?: TransportRung,
): ActiveRung | null {
  if (pin && available[pin]) {
    return { rung: pin, rank: rankOf(pin), endpoint: available[pin]!, pinned: true };
  }
  for (const rung of LADDER_ORDER) {
    const endpoint = available[rung];
    if (endpoint) {
      return { rung, rank: rankOf(rung), endpoint, pinned: false };
    }
  }
  return null;
}
