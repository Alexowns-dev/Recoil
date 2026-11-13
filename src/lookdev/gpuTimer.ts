/**
 * GPU time per frame via EXT_disjoint_timer_query_webgl2 (when the browser offers it).
 * A small ring of queries; results arrive a few frames late.
 */
export class GpuTimer {
  readonly supported: boolean;
  /** Last finished measurements in ms (ring). */
  readonly samples: number[] = [];
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly free: WebGLQuery[] = [];
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.ext;
    this.supported = this.ext !== null;
    if (this.supported) for (let i = 0; i < 6; i++) this.free.push(gl.createQuery());
  }

  begin(): void {
    if (!this.ext || this.active) return;
    // Collect finished results first: with every query in flight none would be free.
    this.poll();
    const q = this.free.pop();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end(): void {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
    this.poll();
  }

  private poll(): void {
    const gl = this.gl;
    const ext = this.ext;
    if (!ext) return;
    while (this.pending.length > 0) {
      const q = this.pending[0] as WebGLQuery;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        this.samples.push(Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6);
        if (this.samples.length > 240) this.samples.shift();
      }
      this.free.push(q);
    }
  }
}

/** Median and 99th percentile of a list of ms values. */
export function spread(values: readonly number[]): { med: number; p99: number } {
  if (values.length === 0) return { med: 0, p99: 0 };
  const s = [...values].sort((a, b) => a - b);
  return {
    med: s[Math.floor(s.length / 2)] as number,
    p99: s[Math.min(s.length - 1, Math.floor(s.length * 0.99))] as number,
  };
}
