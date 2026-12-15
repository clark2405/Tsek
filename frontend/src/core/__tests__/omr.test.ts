import { describe, expect, it } from 'vitest';
import { applyH, decideBubbles, readSheet, solveHomography, warpRect, type RgbaImage } from '../omr';
import { blankItem } from '../scoring';
import {
  decodeStrip,
  encodeStrip,
  FRAME,
  layoutSheet,
  MARKER,
  MARKER_CENTRES,
  STRIP,
  stripCellCentre,
  type LayoutPage,
  type Pt,
} from '../sheetLayout';
import type { Exam, ExamItem } from '../types';

function mc(key: string, opts = 4): ExamItem {
  return { ...blankItem('mc'), key, opts };
}
function tf(key: string): ExamItem {
  return { ...blankItem('tf'), key };
}

function makeExam(items: ExamItem[], id = 'e_test_sheet'): Exam {
  return { id, title: 'Quiz', subject: 'Science', section: '6', lenient: true, at: 0, items };
}

// ---- A fake photo -------------------------------------------------------------

interface Shade {
  letters: string[];
  ink?: number; // grey level of the shading, 0 = black
}

interface PhotoOpts {
  width?: number;
  height?: number;
  /** Where the frame's corners land in the photo: TL, TR, BR, BL. */
  corners?: Pt[];
  noise?: number;
  background?: number;
}

let seed = 1;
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

function photo(page: LayoutPage, shades: Map<number, Shade>, o: PhotoOpts = {}): RgbaImage {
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

function rotateCorners(c: Pt[], quarter: number): Pt[] {
  // The sheet turned in the photo: the frame's TL lands where another corner was.
  return c.map((_, k) => c[(k + quarter) % 4]);
}

const exam = makeExam([
  mc('B'),
  mc('C'),
  mc('A'),
  mc('D'),
  mc('B', 5),
  tf('T'),
  tf('F'),
  tf('T'),
  { ...blankItem('id'), key: 'xylem' },
  mc('A'),
  mc('C'),
  mc('D'),
]);

function answersOf(res: ReturnType<typeof readSheet>) {
  if (!res.ok) throw new Error(`read failed: ${res.reason}`);
  return Object.fromEntries(res.answers.map((a) => [a.item, [a.ans, a.flag]]));
}

describe('sheet layout', () => {
  it('places every item once, inside the frame, with no overlapping bubbles', () => {
    const big = makeExam([
      ...Array.from({ length: 40 }, () => mc('A')),
      ...Array.from({ length: 10 }, () => tf('T')),
      ...Array.from({ length: 5 }, () => ({ ...blankItem('id'), key: 'x' })),
      { ...blankItem('enum'), key: 'a, b, c', need: 3 },
      { ...blankItem('essay'), q: 'Why?', pts: 5 },
      ...Array.from({ length: 8 }, () => mc('A', 6)),
    ]);
    const layout = layoutSheet(big);
    const placed = layout.pages.flatMap((p) => p.items);
    expect(new Set(placed).size).toBe(big.items.length);
    for (const p of layout.pages) {
      for (const b of p.bubbles) {
        expect(b.cx - b.r).toBeGreaterThanOrEqual(0);
        expect(b.cx + b.r).toBeLessThanOrEqual(FRAME.w);
        expect(b.cy + b.r).toBeLessThan(FRAME.h - 15);
      }
      for (let i = 0; i < p.bubbles.length; i++) {
        for (let j = i + 1; j < p.bubbles.length; j++) {
          const a = p.bubbles[i];
          const b = p.bubbles[j];
          expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThan(a.r + b.r);
        }
      }
    }
  });

  it('splits long exams across pages, and the code strip says which page', () => {
    const long = makeExam(Array.from({ length: 130 }, () => mc('A')));
    const layout = layoutSheet(long);
    expect(layout.pages.length).toBe(2);
    expect(decodeStrip(layout.pages[1].strip)?.page).toBe(1);
  });

  it('encodes and decodes the strip, and catches a flipped cell', () => {
    const cells = encodeStrip(0xabc, 0x5d, 2);
    expect(decodeStrip(cells)).toEqual({ examBits: 0xabc, layoutBits: 0x5d, page: 2 });
    for (let i = 3; i < cells.length - 3; i++) {
      const bad = cells.slice();
      bad[i] = !bad[i];
      expect(decodeStrip(bad)?.examBits === 0xabc && decodeStrip(bad)?.layoutBits === 0x5d && decodeStrip(bad)?.page === 2).toBe(false);
    }
  });

  it('changes the layout code when the key changes shape, not when answers change', () => {
    const a = layoutSheet(exam);
    const sameShape = layoutSheet({ ...exam, items: exam.items.map((it) => ({ ...it, key: 'A' })) });
    const moreItems = layoutSheet({ ...exam, items: [...exam.items, mc('A')] });
    expect(sameShape.layoutBits).toBe(a.layoutBits);
    expect(moreItems.layoutBits).not.toBe(a.layoutBits);
  });
});

describe('decideBubbles', () => {
  const L = ['A', 'B', 'C', 'D'];
  it('reads one clear mark', () => {
    expect(decideBubbles(L, [0, 0.5, 0.02, 0])).toEqual({ ans: 'B', flag: '' });
  });
  it('reports two marks', () => {
    expect(decideBubbles(L, [0.5, 0, 0.45, 0])).toEqual({ ans: 'A,C', flag: 'multi' });
  });
  it('takes the dark one over a poor erasure, but flags it', () => {
    expect(decideBubbles(L, [0.6, 0, 0.22, 0])).toEqual({ ans: 'A', flag: 'unclear' });
    expect(decideBubbles(L, [0.15, 0, 0.5, 0])).toEqual({ ans: 'C', flag: 'unclear' });
  });
  it('flags a light mark and leaves a blank blank', () => {
    expect(decideBubbles(L, [0, 0.13, 0, 0])).toEqual({ ans: 'B', flag: 'unclear' });
    expect(decideBubbles(L, [0.01, 0.02, 0, 0.03])).toEqual({ ans: '', flag: '' });
  });
});

describe('readSheet', () => {
  const page = layoutSheet(exam).pages[0];
  const shades = new Map<number, Shade>([
    [0, { letters: ['B'] }],
    [1, { letters: ['C'] }],
    [2, { letters: ['D'] }],
    [3, { letters: ['A', 'D'] }], // two marked
    [4, { letters: ['E'] }],
    [5, { letters: ['T'] }],
    [6, { letters: ['T'] }],
    [7, { letters: ['F'], ink: 120 }], // a light pencil
    // 9: left blank
    [10, { letters: ['C'] }],
    [11, { letters: ['D'] }],
  ]);
  const expected = {
    0: ['B', ''],
    1: ['C', ''],
    2: ['D', ''],
    3: ['A,D', 'multi'],
    4: ['E', ''],
    5: ['T', ''],
    6: ['T', ''],
    7: ['F', ''],
    9: ['', ''],
    10: ['C', ''],
    11: ['D', ''],
  };

  it('reads a tilted photo with uneven light', () => {
    expect(answersOf(readSheet(photo(page, shades), exam))).toEqual(expected);
  });

  it('reads a sheet photographed upside down or sideways', () => {
    const base = [
      { x: 110, y: 130 },
      { x: 800, y: 110 },
      { x: 830, y: 1100 },
      { x: 80, y: 1080 },
    ];
    expect(answersOf(readSheet(photo(page, shades, { corners: rotateCorners(base, 2) }), exam))).toEqual(expected);

    const side = [
      { x: 1090, y: 70 },
      { x: 1110, y: 830 },
      { x: 80, y: 850 },
      { x: 110, y: 90 },
    ];
    expect(
      answersOf(readSheet(photo(page, shades, { width: 1200, height: 900, corners: side }), exam))
    ).toEqual(expected);
  });

  it('reads a sheet that fills most of the frame, at a strong angle', () => {
    const steep = [
      { x: 150, y: 60 },
      { x: 760, y: 90 },
      { x: 880, y: 1170 },
      { x: 20, y: 1150 },
    ];
    expect(answersOf(readSheet(photo(page, shades, { corners: steep, noise: 20 }), exam))).toEqual(expected);
  });

  it('says when the sheet belongs to another exam or an older key', () => {
    const img = photo(page, shades);
    expect(readSheet(img, { ...exam, id: 'e_some_other_exam' })).toEqual({ ok: false, reason: 'other-exam' });
    expect(readSheet(img, { ...exam, items: [...exam.items, mc('A')] })).toEqual({ ok: false, reason: 'old-key' });
  });

  it('says when there is no sheet in the photo', () => {
    const w = 600;
    const h = 800;
    const data = new Uint8ClampedArray(w * h * 4).fill(200);
    expect(readSheet({ width: w, height: h, data }, exam).ok).toBe(false);
  });

  it('reads page 2 of a long exam', () => {
    const long = makeExam(Array.from({ length: 130 }, (_, i) => mc('ABCD'[i % 4])));
    const p2 = layoutSheet(long).pages[1];
    const shade2 = new Map<number, Shade>(p2.items.map((i) => [i, { letters: ['ABCD'[i % 4]] }]));
    const res = readSheet(photo(p2, shade2), long);
    expect(res.ok && res.page).toBe(1);
    if (!res.ok) return;
    expect(res.answers.every((a) => a.ans === 'ABCD'[a.item % 4] && a.flag === '')).toBe(true);
  });

  it('cuts out a written box, straightened', () => {
    const res = readSheet(photo(page, shades), exam);
    if (!res.ok) throw new Error(res.reason);
    const field = res.layoutPage.fields.find((f) => f.kind === 'item')!;
    const crop = warpRect(photo(page, shades), res.H, field.rect, 5);
    expect(crop.width).toBe(Math.round(field.rect.w * 5));
    expect(crop.height).toBe(Math.round(field.rect.h * 5));
  });
});
