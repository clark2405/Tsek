// Browser side of reading a Tsek sheet: photo → pixels → reader → crops.
// Everything here runs on the device. Nothing is uploaded.
//
// The reader is the Rust core in a worker when it can run, else the
// TypeScript core (see lib/omrEngine.ts). Both give the same answers.

import { readSheet, warpRect, type OmrAnswer, type OmrFailure, type RgbaImage } from '../core/omr';
import { cropBoxes } from '../core/sheetLayout';
import type { Exam } from '../core/types';
import { dropRustReader, engineMode, rustReader, type WorkerScan } from './omrEngine';

/** Long side of the photo we read, in pixels. Enough for 6+ px per mm on the sheet. */
const READ_SIZE = 1600;

export type SheetScan =
  | {
      ok: true;
      page: number;
      pageCount: number;
      items: number[]; // items printed on this page
      answers: OmrAnswer[];
      crops: { name?: string; items: Record<number, string> };
    }
  | { ok: false; reason: OmrFailure };

export const SCAN_ERRORS: Record<OmrFailure, string> = {
  'no-corners': 'Can’t find the 4 black corner squares. Retake with the whole sheet in view.',
  'no-code': 'Can’t read the strip at the bottom. Retake flat, in good light.',
  'other-exam': 'This sheet is for a different exam. Open that exam to check it.',
  'old-key': 'This sheet was printed before the key changed. Print new sheets, or type the answers.',
  'bad-page': 'This page isn’t part of this exam’s sheet.',
};

async function loadPixels(file: Blob): Promise<RgbaImage> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('Can’t open this photo type. Use JPG or PNG.');
  }
  const k = Math.min(1, READ_SIZE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Couldn’t prepare the photo');
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function toDataUrl(img: RgbaImage): string {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function copyOf(img: RgbaImage): RgbaImage {
  return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
}

/** The TypeScript reader, on this thread. */
function readHere(img: RgbaImage, exam: Exam): SheetScan {
  const res = readSheet(img, exam);
  if (!res.ok) return res;
  const boxes = cropBoxes(res.layoutPage);
  const crops: { name?: string; items: Record<number, string> } = { items: {} };
  crops.name = toDataUrl(warpRect(img, res.H, boxes.name, 5));
  for (const [item, rect] of boxes.items) crops.items[item] = toDataUrl(warpRect(img, res.H, rect, 5));
  return {
    ok: true,
    page: res.page,
    pageCount: res.pageCount,
    items: res.layoutPage.items,
    answers: res.answers,
    crops,
  };
}

function fromWorker(r: WorkerScan): SheetScan {
  if (!r.res.ok) return r.res;
  const crops: { name?: string; items: Record<number, string> } = { items: {} };
  if (r.crops) {
    crops.name = toDataUrl(r.crops.name);
    for (const [item, img] of r.crops.items) crops.items[item] = toDataUrl(img);
  }
  return {
    ok: true,
    page: r.res.page,
    pageCount: r.res.pageCount,
    items: r.res.layoutPage.items,
    answers: r.res.answers,
    crops,
  };
}

/** What a reading decided, without the pictures: for comparing the two readers. */
function decisions(s: SheetScan) {
  return s.ok ? { page: s.page, answers: s.answers.map((a) => [a.item, a.ans, a.flag]) } : { reason: s.reason };
}

export async function scanSheetPhoto(file: Blob, exam: Exam): Promise<SheetScan> {
  const img = await loadPixels(file);
  const mode = engineMode();
  if (mode === 'ts') return readHere(img, exam);

  const reader = await rustReader();
  if (!reader) return readHere(img, exam);

  // The pixels move to the worker, so keep a copy when we must read them again.
  const spare = mode === 'compare' ? copyOf(img) : null;
  let scan: SheetScan;
  try {
    const t0 = performance.now();
    const r = await reader.scan(img, exam);
    scan = fromWorker(r);
    if (spare) {
      const t1 = performance.now();
      const ts = readHere(copyOf(spare), exam);
      const tsMs = performance.now() - t1;
      const same = JSON.stringify(decisions(ts)) === JSON.stringify(decisions(scan));
      console.info(
        `Tsek reader: Rust ${r.readMs.toFixed(0)} ms (${(t1 - t0).toFixed(0)} ms with crops), ` +
          `TypeScript ${tsMs.toFixed(0)} ms with crops. ${same ? 'Same answers.' : 'DIFFERENT answers:'}`
      );
      if (!same) console.warn({ rust: decisions(scan), typescript: decisions(ts) });
    }
  } catch (err) {
    console.warn('Tsek: the Rust reader failed on this photo; using the TypeScript reader.', err);
    dropRustReader();
    return readHere(spare ?? (await loadPixels(file)), exam);
  }
  return scan;
}
