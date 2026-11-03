/** Hands the viewer a JSON file to save. */
export function downloadJson(fileName: string, text: string): void {
  downloadBlob(fileName, new Blob([text], { type: 'application/json' }));
}

/** Hands the viewer any file to save (clips: a video). */
export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  // Some browsers start reading the file a moment after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
