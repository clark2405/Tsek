// Reads a photo of a printed Tsek sheet on the device, with no network.
//
// 1. Find the four solid corner squares.
// 2. Work out the perspective from the sheet (in mm) to the photo (in pixels).
// 3. Read the code strip, which says which exam, key layout and page this is,
//    and which way up the sheet is.
// 4. Measure how dark each bubble is and decide the answer for each item.
//
// Written answers are not read here. readSheet gives back where each written box
// is, so the app can cut it out for the teacher (or for Claude, later).

import {
  decodeStrip,
  FRAME,
  layoutSheet,
  MARKER,
  MARKER_CENTRES,
  STRIP,
  STRIP_CELLS,
  STRIP_X,
  stripCellCentre,
  type LayoutBubble,
  type LayoutPage,
  type MmRect,
  type Pt,
} from './sheetLayout';
import type { Exam } from './types';

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** Row-major 3×3 matrix that maps sheet mm to photo pixels. */
export type Homography = number[];

export type OmrFlag = '' | 'unclear' | 'multi';

export interface OmrAnswer {
  item: number;
  ans: string; // '' for blank, 'A', 'T', or 'A,C' when several are marked
  flag: OmrFlag;
  darkness: number[]; // per option, after subtracting the page's empty-bubble level
}

export type OmrFailure = 'no-corners' | 'no-code' | 'other-exam' | 'old-key' | 'bad-page';

export type OmrResult =
  | {
      ok: true;
      page: number;
      pageCount: number;
      layoutPage: LayoutPage;
      H: Homography;
      answers: OmrAnswer[];
    }
  | { ok: false; reason: OmrFailure };

// ---- Tuning ----------------------------------------------------------------

/** Darkness above the page's empty-bubble level that counts as shaded. */
export const FILL = 0.2;
/** Darkness that is more than a stray mark but less than a clear shade. */
export const FAINT = 0.09;
/** A leftover mark this dark next to a shaded bubble is worth a look. */
export const ERASURE = 0.12;

// ---- Geometry --------------------------------------------------------------

export function solveHomography(src: Pt[], dst: Pt[]): Homography | null {
  // Solve for h (h33 = 1) from four point pairs: an 8×8 linear system.
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-10) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
    }
  }
  const h = A.map((row, i) => row[n] / row[i]);
  return [...h, 1];
}

export function applyH(H: Homography, p: Pt): Pt {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w,
  };
}

// ---- Pixels ----------------------------------------------------------------

export function toGray(img: RgbaImage): Float32Array {
  const { width: w, height: h, data } = img;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  }
  return g;
}

function sampleGray(g: Float32Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 255;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const a = g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx;
  const b = g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx;
  return a * (1 - fy) + b * fy;
}

// ---- Finding the corner squares ---------------------------------------------

interface Blob {
  x: number;
  y: number;
  area: number;
}

/** Solid, roughly square dark blobs: the corner squares and a few look-alikes. */
export function findSquareBlobs(g: Float32Array, w: number, h: number): Blob[] {
  const L = Math.max(w, h);
  // Local mean through an integral image, so shadows across the page don't matter.
  const W1 = w + 1;
  const integ = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      integ[(y + 1) * W1 + x + 1] = integ[y * W1 + x + 1] + row;
    }
  }
  const R = Math.max(8, Math.round(L / 14));
  const dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R);
    const y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(w, x + R + 1);
      const sum =
        integ[y1 * W1 + x1] - integ[y0 * W1 + x1] - integ[y1 * W1 + x0] + integ[y0 * W1 + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const v = g[y * w + x];
      if (v < mean * 0.7 && v < 150) dark[y * w + x] = 1;
    }
  }

  const minSide = L * 0.012;
  const maxSide = L * 0.16;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const order = new Int32Array(w * h);
  const blobs: Blob[] = [];

  for (let start = 0; start < w * h; start++) {
    if (!dark[start] || seen[start]) continue;
    let sp = 0;
    let n = 0;
    stack[sp++] = start;
    seen[start] = 1;
    let sx = 0;
    let sy = 0;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;
    while (sp) {
      const p = stack[--sp];
      order[n++] = p;
      const px = p % w;
      const py = (p - px) / w;
      sx += px;
      sy += py;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (px > 0 && dark[p - 1] && !seen[p - 1]) (seen[p - 1] = 1), (stack[sp++] = p - 1);
      if (px < w - 1 && dark[p + 1] && !seen[p + 1]) (seen[p + 1] = 1), (stack[sp++] = p + 1);
      if (py > 0 && dark[p - w] && !seen[p - w]) (seen[p - w] = 1), (stack[sp++] = p - w);
      if (py < h - 1 && dark[p + w] && !seen[p + w]) (seen[p + w] = 1), (stack[sp++] = p + w);
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw < minSide || bh < minSide || bw > maxSide || bh > maxSide) continue;
    if (minX === 0 || minY === 0 || maxX === w - 1 || maxY === h - 1) continue;
    const cx = sx / n;
    const cy = sy / n;
    let maxD2 = 0;
    for (let k = 0; k < n; k++) {
      const p = order[k];
      const dx = (p % w) - cx;
      const dy = Math.floor(p / w) - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxD2) maxD2 = d2;
    }
    // A filled square has area = 2 × (centre-to-corner distance)². A filled disc
    // has π, and rings, letters and pen strokes have far less.
    const k = n / Math.max(1, maxD2);
    if (k < 1.5 || k > 2.7) continue;
    blobs.push({ x: cx + 0.5, y: cy + 0.5, area: n });
  }
  return blobs;
}

function isConvexQuad(q: Pt[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

// ---- The code strip --------------------------------------------------------

function readStrip(
  g: Float32Array,
  w: number,
  h: number,
  H: Homography
): ReturnType<typeof decodeStrip> {
  const cellMean = (c: Pt, half: number) => {
    let s = 0;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const p = applyH(H, { x: c.x + dx * half, y: c.y + dy * half });
        s += sampleGray(g, w, h, p.x, p.y);
        n++;
      }
    }
    return s / n;
  };
  const means = Array.from({ length: STRIP_CELLS }, (_, i) =>
    cellMean(stripCellCentre(i), STRIP.cell * 0.22)
  );
  // Paper: a line just above the strip. Ink: the middle of the corner squares.
  const paper: number[] = [];
  for (let x = STRIP_X; x <= STRIP_X + STRIP_CELLS * STRIP.cell; x += 2) {
    const p = applyH(H, { x, y: STRIP.y - 2.2 });
    paper.push(sampleGray(g, w, h, p.x, p.y));
  }
  paper.sort((a, b) => a - b);
  const white = paper[Math.floor(paper.length * 0.8)];
  const black =
    MARKER_CENTRES.reduce((s, c) => s + cellMean(c, MARKER * 0.2), 0) / MARKER_CENTRES.length;
  if (white - black < 50) return null;
  const mid = (white + black) / 2;
  const margin = (white - black) * 0.15;
  const cells: boolean[] = [];
  for (const m of means) {
    if (Math.abs(m - mid) < margin) return null;
    cells.push(m < mid);
  }
  return decodeStrip(cells);
}

// ---- Bubbles ---------------------------------------------------------------

function bubbleDarkness(
  g: Float32Array,
  w: number,
  h: number,
  H: Homography,
  b: LayoutBubble
): number {
  const inner: number[] = [];
  const steps = 4;
  const rIn = b.r * 0.6;
  for (let iy = -steps; iy <= steps; iy++) {
    for (let ix = -steps; ix <= steps; ix++) {
      const dx = (ix / steps) * rIn;
      const dy = (iy / steps) * rIn;
      if (dx * dx + dy * dy > rIn * rIn) continue;
      const p = applyH(H, { x: b.cx + dx, y: b.cy + dy });
      inner.push(sampleGray(g, w, h, p.x, p.y));
    }
  }
  const ring: number[] = [];
  for (const k of [1.3, 1.55]) {
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * Math.PI * 2;
      const p = applyH(H, { x: b.cx + Math.cos(t) * b.r * k, y: b.cy + Math.sin(t) * b.r * k });
      ring.push(sampleGray(g, w, h, p.x, p.y));
    }
  }
  ring.sort((x, y) => x - y);
  const white = Math.max(40, ring[Math.floor(ring.length * 0.85)]);
  const mean = inner.reduce((s, v) => s + v, 0) / inner.length;
  return Math.max(0, Math.min(1, (white - mean) / white));
}

/** Decide one item from how dark each option is (after the empty level is removed). */
export function decideBubbles(letters: string[], v: number[]): { ans: string; flag: OmrFlag } {
  const idx = v.map((_, i) => i).sort((a, b) => v[b] - v[a]);
  const top = v[idx[0]];
  const second = idx.length > 1 ? v[idx[1]] : 0;
  const strong = idx.filter((i) => v[i] >= FILL);

  if (strong.length === 0) {
    if (top >= FAINT && top - second >= FAINT * 0.8) return { ans: letters[idx[0]], flag: 'unclear' };
    if (top >= FAINT) return { ans: '', flag: 'unclear' };
    return { ans: '', flag: '' };
  }
  if (strong.length === 1) {
    // A second bubble with a visible mark is usually a poor erasure: keep the
    // dark one, and ask the teacher to look.
    if (second >= FAINT && second >= Math.min(top * 0.55, ERASURE)) {
      return { ans: letters[idx[0]], flag: 'unclear' };
    }
    return { ans: letters[idx[0]], flag: '' };
  }
  // Two or more shaded. If one is far darker, the rest are likely erasures.
  if (second < top * 0.5) return { ans: letters[idx[0]], flag: 'unclear' };
  const marked = strong.slice().sort((a, b) => a - b).map((i) => letters[i]);
  return { ans: marked.join(','), flag: 'multi' };
}

// ---- Putting it together ---------------------------------------------------

type SheetHit = { H: Homography; code: NonNullable<ReturnType<typeof decodeStrip>>; corners: Pt[] };

/**
 * Finds the sheet in a photo: four corner squares whose code strip decodes.
 * `match` is a sheet of this exam; `other` is a Tsek sheet of another one.
 */
function locateSheet(
  g: Float32Array,
  w: number,
  h: number,
  layout: ReturnType<typeof layoutSheet>
): { match: SheetHit | null; other: SheetHit | null; blobs: number } {
  const blobs = findSquareBlobs(g, w, h);
  if (blobs.length < 4) return { match: null, other: null, blobs: blobs.length };

  // The best few blobs toward each corner of the photo.
  const dirs: Array<(b: Blob) => number> = [
    (b) => -(b.x + b.y), // top left
    (b) => b.x - b.y, // top right
    (b) => b.x + b.y, // bottom right
    (b) => b.y - b.x, // bottom left
  ];
  const picks = dirs.map((f) =>
    blobs
      .slice()
      .sort((a, b) => f(b) - f(a))
      .slice(0, 3)
  );

  let match: SheetHit | null = null;
  let other: SheetHit | null = null;
  const L = Math.max(w, h);

  search: for (let rank = 0; rank <= 9; rank++) {
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++)
        for (let c = 0; c < 3; c++)
          for (let d = 0; d < 3; d++) {
            if (a + b + c + d !== rank) continue;
            const quad = [picks[0][a], picks[1][b], picks[2][c], picks[3][d]];
            if (quad.some((q) => !q) || new Set(quad).size < 4) continue;
            if (!isConvexQuad(quad)) continue;
            const areas = quad.map((q) => q.area);
            if (Math.max(...areas) > Math.min(...areas) * 4) continue;
            const minSide = Math.min(
              ...quad.map((q, i) => Math.hypot(q.x - quad[(i + 1) % 4].x, q.y - quad[(i + 1) % 4].y))
            );
            if (minSide < L * 0.2) continue;

            for (let r = 0; r < 4; r++) {
              const dst = MARKER_CENTRES.map((_, k) => quad[(k + r) % 4]);
              const H = solveHomography([...MARKER_CENTRES], dst);
              if (!H) continue;
              // The corner squares must be about the size the perspective predicts.
              const sidePx = Math.hypot(dst[1].x - dst[0].x, dst[1].y - dst[0].y);
              const predicted = (sidePx / (FRAME.w - MARKER)) * MARKER;
              const actual = Math.sqrt(quad[r % 4].area);
              if (actual < predicted * 0.5 || actual > predicted * 1.8) continue;
              const code = readStrip(g, w, h, H);
              if (!code) continue;
              const hit = { H, code, corners: quad.map((q) => ({ x: q.x, y: q.y })) };
              if (code.examBits === layout.examBits) {
                match = hit;
                break search;
              }
              other = other || hit;
            }
          }
  }
  return { match, other, blobs: blobs.length };
}

/**
 * For the live camera: where the sheet's corners are in this frame (TL, TR,
 * BR, BL of the photo), and whether it is a sheet of this exam. Null when no
 * Tsek sheet is in view.
 */
export function findSheet(
  img: RgbaImage,
  exam: Pick<Exam, 'id' | 'items'>
): { corners: Pt[]; sameExam: boolean } | null {
  const g = toGray(img);
  const { match, other } = locateSheet(g, img.width, img.height, layoutSheet(exam));
  const hit = match ?? other;
  return hit ? { corners: hit.corners, sameExam: Boolean(match) } : null;
}

export function readSheet(img: RgbaImage, exam: Pick<Exam, 'id' | 'items'>): OmrResult {
  const { width: w, height: h } = img;
  const g = toGray(img);
  const layout = layoutSheet(exam);
  const { match, other, blobs } = locateSheet(g, w, h, layout);
  if (blobs < 4) return { ok: false, reason: 'no-corners' };

  if (!match) {
    if (other) return { ok: false, reason: 'other-exam' };
    return { ok: false, reason: 'no-code' };
  }
  if (match.code.layoutBits !== layout.layoutBits) return { ok: false, reason: 'old-key' };
  const layoutPage = layout.pages[match.code.page];
  if (!layoutPage) return { ok: false, reason: 'bad-page' };

  const H = match.H;
  const raw = layoutPage.bubbles.map((b) => bubbleDarkness(g, w, h, H, b));
  // The empty-bubble level: most bubbles on a page are empty (at most half are
  // shaded, on an all true/false page), so the 25th percentile is an empty one.
  const sorted = raw.slice().sort((a, b) => a - b);
  const base = sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.25)] : 0;

  const byItem = new Map<number, { letters: string[]; v: number[] }>();
  layoutPage.bubbles.forEach((b, i) => {
    const e = byItem.get(b.item) || { letters: [], v: [] };
    e.letters.push(b.letter);
    e.v.push(Math.max(0, raw[i] - base));
    byItem.set(b.item, e);
  });
  const answers: OmrAnswer[] = [];
  for (const [item, e] of byItem) {
    const d = decideBubbles(e.letters, e.v);
    answers.push({ item, ans: d.ans, flag: d.flag, darkness: e.v });
  }
  answers.sort((a, b) => a.item - b.item);

  return { ok: true, page: match.code.page, pageCount: layout.pages.length, layoutPage, H, answers };
}

/** Cut a box out of the photo and straighten it, at `scale` pixels per mm. */
export function warpRect(img: RgbaImage, H: Homography, rect: MmRect, scale = 6): RgbaImage {
  const ow = Math.max(1, Math.round(rect.w * scale));
  const oh = Math.max(1, Math.round(rect.h * scale));
  const out = new Uint8ClampedArray(ow * oh * 4);
  const { width: w, height: h, data } = img;
  for (let v = 0; v < oh; v++) {
    for (let u = 0; u < ow; u++) {
      const p = applyH(H, { x: rect.x + (u + 0.5) / scale, y: rect.y + (v + 0.5) / scale });
      const o = (v * ow + u) * 4;
      const x = Math.min(w - 1, Math.max(0, p.x));
      const y = Math.min(h - 1, Math.max(0, p.y));
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      for (let ch = 0; ch < 3; ch++) {
        const a = data[(y0 * w + x0) * 4 + ch] * (1 - fx) + data[(y0 * w + x1) * 4 + ch] * fx;
        const b = data[(y1 * w + x0) * 4 + ch] * (1 - fx) + data[(y1 * w + x1) * 4 + ch] * fx;
        out[o + ch] = a * (1 - fy) + b * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { width: ow, height: oh, data: out };
}
