/**
 * Injected before the game loads: a GPU timer query around every animation-frame callback
 * (the game draws its whole frame in one), results collected in `window.__gpuMs`; the CPU
 * time of each callback in `window.__cpuMs`.
 */
export const GPU_PROBE = `(() => {
  const samples = (window.__gpuMs = []);
  // CPU time of each frame callback (main thread), for spikes.
  const cpu = (window.__cpuMs = []);
  let gl = null, ext = null;
  const contexts = [];
  const pending = [];
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, opts) {
    const ctx = getContext.call(this, kind, opts);
    if (kind === 'webgl2' && ctx) {
      contexts.push(ctx);
      // The game probes the GPU with a throwaway context first: time the one on the page.
    }
    return ctx;
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    let q = null;
    if (!gl) {
      gl = contexts.find((c) => c.canvas.isConnected) ?? null;
      ext = gl ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    }
    if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
    const c0 = performance.now();
    try { cb(t); } finally {
      if (gl) cpu.push(performance.now() - c0);
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(q); }
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const done = pending.shift();
        const ms = Number(gl.getQueryParameter(done, gl.QUERY_RESULT)) / 1e6;
        if (ms > 0.05) samples.push(ms);
        gl.deleteQuery(done);
      }
    }
  });
})()`;
