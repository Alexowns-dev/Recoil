import { Prng } from '../../sim/prng';
import { LatencyLink } from '../latencyLink';
import type { ClientMsg, ServerMsg } from '../protocol';

/**
 * Makes a fast connection slow on purpose (`?lag=80&jitter=20`), so online play can be felt
 * under internet conditions with the server on the same PC. Both directions get the delay
 * (ping is about twice `lagMs`); message order is kept, like on a real WebSocket.
 */
export class LaggedPipe {
  private readonly up: LatencyLink<ClientMsg>;
  private readonly down: LatencyLink<ServerMsg>;

  constructor(
    readonly lagMs: number,
    readonly jitterMs: number,
    seed: number,
    private readonly sendOut: (msg: ClientMsg) => void,
    private readonly deliverIn: (msg: ServerMsg) => void,
    private readonly now: () => number,
  ) {
    const rng = new Prng(seed);
    this.up = new LatencyLink(rng, lagMs, jitterMs);
    this.down = new LatencyLink(rng, lagMs, jitterMs);
  }

  send(msg: ClientMsg): void {
    this.up.send(msg, this.now());
  }

  receive(msg: ServerMsg): void {
    this.down.send(msg, this.now());
  }

  /** Hands over what is due; call often (every few ms). */
  pump(): void {
    const t = this.now();
    this.up.deliver(t, this.sendOut);
    this.down.deliver(t, this.deliverIn);
  }
}

/** Reads `?lag=` and `?jitter=` (one-way ms); null without `lag`. */
export function lagFromUrl(search: string): { lagMs: number; jitterMs: number } | null {
  const params = new URLSearchParams(search);
  const lag = Number(params.get('lag'));
  if (!params.has('lag') || !Number.isFinite(lag) || lag <= 0) return null;
  const lagMs = Math.min(lag, 1000);
  const jitter = Number(params.get('jitter') ?? 0);
  const jitterMs = Number.isFinite(jitter) ? Math.max(0, Math.min(jitter, lagMs)) : 0;
  return { lagMs, jitterMs };
}
