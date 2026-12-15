import type { ClaudeDownloadService } from './storage';

export async function prepPhoto(file: File): Promise<Blob> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('Can’t open this photo type. Use JPG or PNG.');
  }
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Couldn’t prepare the photo');
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Couldn’t prepare the photo'))),
      'image/jpeg',
      0.86
    )
  );
}

export async function saveDownloadFile(
  filename: string,
  data: string,
  downloadService?: ClaudeDownloadService | null
): Promise<{ ok: boolean; message: string }> {
  if (downloadService) {
    try {
      await downloadService.save({ filename, data });
      return { ok: true, message: `✓ Saved ${filename}` };
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code;
      if (code === 'declined') return { ok: false, message: '' };
      return {
        ok: false,
        message:
          code === 'host_unavailable'
            ? 'Open this on a computer or in a browser to save files'
            : 'Couldn’t save the file',
      };
    }
  }

  try {
    const mime = filename.endsWith('.csv') ? 'text/csv' : 'text/html';
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { ok: true, message: `✓ Saved ${filename}` };
  } catch {
    return { ok: false, message: 'Couldn’t save the file here' };
  }
}
