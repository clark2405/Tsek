// A made-up photo of a printed Tsek sheet: tilted, unevenly lit and noisy.
// Shared by the reader tests and the TypeScript-vs-Rust comparison.

import { applyH, solveHomography, type RgbaImage } from '../../omr';
import { FRAME, MARKER, MARKER_CENTRES, STRIP, stripCellCentre, type LayoutPage, type Pt } from '../../sheetLayout';

export interface Shade {
  letters: string[];
  ink?: number; // grey level of the shading, 0 = black
}

export interface PhotoOpts {
  width?: number;
  height?: number;
  /** Where the frame's corners land in the photo: TL, TR, BR, BL. */
  corners?: Pt[];
  noise?: number;
  background?: number;
}

let seed = 1;
/** Start the noise sequence over, so a photo can be made twice the same. */
export function resetNoise(s = 1) {
  seed = s;
}
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

/** Paper brightness at a point on the sheet, in mm. */
function paperAt(page: LayoutPage, shades: Map<number, Shade>, x: number, y: number): number {
  const paperMargin = 12;
  if (x < -paperMargin || y < -paperMargin || x > FRAME.w + paperMargin || y > FRAME.h + paperMargin) {
    return -1; // off the paper
  }
  for (const c of MARKER_CENTRES) {
    if (Math.abs(x - c.x) <= MARKER / 2 && Math.abs(y - c.y) <= MARKER / 2) return 25;
  }
  for (let i = 0; i < page.strip.length; i++) {
    if (!page.strip[i]) continue;
    const c = stripCellCentre(i);
    if (Math.abs(x - c.x) <= STRIP.cell / 2 && Math.abs(y - c.y) <= STRIP.cell / 2) return 25;
  }
  for (const b of page.bubbles) {
    const d = Math.hypot(x - b.cx, y - b.cy);
    if (d > b.r + 0.2) continue;
    const s = shades.get(b.item);
    if (s && s.letters.includes(b.letter) && d < b.r * 0.95) return s.ink ?? 70;
    if (Math.abs(d - b.r) < 0.16) return 40; // the printed circle
    if (d < 0.9 && Math.abs(x - b.cx) < 0.5) return 170; // the faint letter
    return 238;
  }
  for (const f of page.fields) {
    const r = f.rect;
    const onEdge =
      x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h &&
      (Math.abs(y - (r.y + r.h)) < 0.18 || (f.kind !== 'item' && (Math.abs(y - r.y) < 0.18 || Math.abs(x - r.x) < 0.18 || Math.abs(x - (r.x + r.w)) < 0.18)));
    if (onEdge) return 40;
  }
  // Header text: a dark band where the title is printed.
  if (y > 1 && y < 6 && x > 15 && x < 90) return ((x * 3) | 0) % 2 ? 40 : 238;
  return 238;
}

export function photo(page: LayoutPage, shades: Map<number, Shade>, o: PhotoOpts = {}): RgbaImage {
  const width = o.width ?? 900;
  const height = o.height ?? 1200;
  const corners = o.corners ?? [
    { x: 110, y: 130 },
    { x: 800, y: 110 },
    { x: 830, y: 1100 },
    { x: 80, y: 1080 },
  ];
  const frame = [
    { x: 0, y: 0 },
    { x: FRAME.w, y: 0 },
    { x: FRAME.w, y: FRAME.h },
    { x: 0, y: FRAME.h },
  ];
  const inv = solveHomography(corners, frame)!;
  const data = new Uint8ClampedArray(width * height * 4);
  const noise = o.noise ?? 12;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const p = applyH(inv, { x: px + 0.5, y: py + 0.5 });
      let v = paperAt(page, shades, p.x, p.y);
      if (v < 0) v = o.background ?? 95;
      // Uneven light, darker toward the bottom right, plus sensor noise.
      v = v * (1 - 0.18 * (px / width) * (py / height)) + (rnd() - 0.5) * noise;
      const i = (py * width + px) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

export function rotateCorners(c: Pt[], quarter: number): Pt[] {
  // The sheet turned in the photo: the frame's TL lands where another corner was.
  return c.map((_, k) => c[(k + quarter) % 4]);
}
