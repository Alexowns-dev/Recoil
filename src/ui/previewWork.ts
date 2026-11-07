/** Yield between preparation steps; a busy menu always gets a chance to paint first. */
export function previewWork(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => resolve(), { timeout: 500 });
    } else setTimeout(resolve, 32);
  });
}
