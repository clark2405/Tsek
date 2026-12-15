// Browser side of reading a Tsek sheet: photo → pixels → readSheet → crops.
// Everything here runs on the device. Nothing is uploaded.

import { readSheet, warpRect, type OmrAnswer, type OmrFailure, type RgbaImage } from '../core/omr';
import { HEADER, type MmRect } from '../core/sheetLayout';
import type { Exam } from '../core/types';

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

function union(rects: MmRect[], pad: number): MmRect {
  const x0 = Math.min(...rects.map((r) => r.x)) - pad;
  const y0 = Math.min(...rects.map((r) => r.y)) - pad;
  const x1 = Math.max(...rects.map((r) => r.x + r.w)) + pad;
  const y1 = Math.max(...rects.map((r) => r.y + r.h)) + pad;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export async function scanSheetPhoto(file: Blob, exam: Exam): Promise<SheetScan> {
  const img = await loadPixels(file);
  const res = readSheet(img, exam);
  if (!res.ok) return res;

  const crops: { name?: string; items: Record<number, string> } = { items: {} };
  crops.name = toDataUrl(warpRect(img, res.H, HEADER.name, 5));
  const byItem = new Map<number, MmRect[]>();
  for (const f of res.layoutPage.fields) {
    if (f.kind !== 'item' || f.item == null) continue;
    byItem.set(f.item, [...(byItem.get(f.item) || []), f.rect]);
  }
  for (const [item, rects] of byItem) {
    // A little room above the line, where the writing sits.
    const r = union(rects, 1);
    crops.items[item] = toDataUrl(warpRect(img, res.H, { ...r, y: r.y - 1.5, h: r.h + 1.5 }, 5));
  }

  return {
    ok: true,
    page: res.page,
    pageCount: res.pageCount,
    items: res.layoutPage.items,
    answers: res.answers,
    crops,
  };
}
