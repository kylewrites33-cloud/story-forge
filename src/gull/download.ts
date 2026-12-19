/** Hand a file made on this device to the browser's downloads (Gull's own copy of Sparrow's, so Gull loads none of
 * Sparrow's screens). */
export function downloadBytes(bytes: Uint8Array, name: string, type: string): void {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Whether this device can hand a file to another app (the share sheet: Google Drive, Files, Mail), 2026-12-19. */
export function canSend(name: string, type: string): boolean {
  try {
    const n = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    return typeof n.share === 'function' && typeof n.canShare === 'function' && n.canShare({ files: [new File([new Uint8Array(1)], name, { type })] });
  } catch { return false; }
}

/** Hand a made file to the device's share sheet (Kyle, 2026-12-19: "maybe wed export to my drive"): Google Drive, or
 * Save to Files and a Drive folder. Answers false when the share sheet was closed without sending. */
export async function sendBytes(bytes: Uint8Array, name: string, type: string): Promise<boolean> {
  const file = new File([bytes as Uint8Array<ArrayBuffer>], name, { type });
  try { await navigator.share({ files: [file], title: name }); return true; } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
    throw e;
  }
}
