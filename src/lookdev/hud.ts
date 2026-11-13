/** A small text panel with the lookdev scene's numbers (preset, frame and GPU time, draws). */
export function createLookdevHud(root: HTMLElement): { set(text: string): void } {
  const el = document.createElement('pre');
  el.style.cssText =
    'position:fixed;left:12px;top:12px;margin:0;padding:8px 10px;font:12px/1.45 monospace;' +
    'color:#eef;background:rgba(10,14,22,.62);border-radius:6px;pointer-events:none;z-index:5';
  root.appendChild(el);
  return {
    set(text) {
      el.textContent = text;
    },
  };
}
