// Geometry of the printed Tsek answer sheet, in millimetres.
//
// The sheet is drawn from this layout (sheet.ts) and read back from a photo
// with the same layout (omr.ts), so a bubble is always where the reader looks
// for it. Every position is measured from the top-left corner of the frame:
// the box whose four corners hold the solid corner squares.

import { enumKeys, LET } from './scoring';
import type { Exam, ExamItem } from './types';

export interface MmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Pt {
  x: number;
  y: number;
}

export interface LayoutBubble {
  item: number; // index into exam.items
  letter: string; // A, B, C … or T / F
  cx: number;
  cy: number;
  r: number;
}

export interface LayoutLabel {
  text: string;
  x: number; // right edge of the number
  y: number; // vertical centre
}

export type FieldKind = 'name' | 'section' | 'date' | 'score' | 'item';

export interface LayoutField {
  kind: FieldKind;
  label: string;
  rect: MmRect;
  item?: number;
  sub?: number; // enumeration line, 0-based
}

export interface LayoutEssay {
  item: number;
  textRect: MmRect;
}

export interface LayoutPage {
  index: number;
  items: number[]; // item indexes on this page, in order
  bubbles: LayoutBubble[];
  labels: LayoutLabel[];
  fields: LayoutField[];
  essays: LayoutEssay[];
  strip: boolean[]; // code strip cells, left to right
}

export interface SheetLayout {
  examBits: number;
  layoutBits: number;
  pages: LayoutPage[];
  overflow: boolean; // true when the items need more pages than the code can say
}

// ---- Fixed geometry --------------------------------------------------------

/** The frame fits A4 and short bond (US Letter) with 12 mm margins. */
export const FRAME = { w: 182, h: 254 } as const;
export const MARKER = 9; // side of each solid corner square
export const MARKER_CENTRES: readonly [Pt, Pt, Pt, Pt] = [
  { x: MARKER / 2, y: MARKER / 2 }, // top left
  { x: FRAME.w - MARKER / 2, y: MARKER / 2 }, // top right
  { x: FRAME.w - MARKER / 2, y: FRAME.h - MARKER / 2 }, // bottom right
  { x: MARKER / 2, y: FRAME.h - MARKER / 2 }, // bottom left
];

export const BUBBLE_R = 2.6;
export const BUBBLE_PITCH = 6.6;
const NUM_W = 8; // room for "100." left of the bubbles
const ROW_H = 7.5;
const BLOCK_GAP = 4;
const ITEMS_TOP = 50;
const ITEMS_BOTTOM = FRAME.h - 17;
export const FOOTER_Y = FRAME.h - 15;

export const STRIP = {
  cell: 4,
  y: FRAME.h - MARKER / 2 - 2, // top of the cells; centred on the bottom markers
  start: [true, true, false],
  stop: [false, true, true],
  examBits: 12,
  layoutBits: 8,
  pageBits: 2,
  checkBits: 4,
} as const;
export const STRIP_CELLS =
  STRIP.start.length +
  STRIP.examBits +
  STRIP.layoutBits +
  STRIP.pageBits +
  STRIP.checkBits +
  STRIP.stop.length;
export const STRIP_X = (FRAME.w - STRIP_CELLS * STRIP.cell) / 2;
export const MAX_PAGES = 1 << STRIP.pageBits;

export const HEADER: Record<'name' | 'section' | 'date' | 'score', MmRect> = {
  name: { x: 0, y: 17, w: 120, h: 10 },
  section: { x: 0, y: 29, w: 84, h: 10 },
  date: { x: 88, y: 29, w: 32, h: 10 },
  score: { x: 124, y: 17, w: 58, h: 22 },
};

// ---- Codes -----------------------------------------------------------------

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mcOpts(it: ExamItem): number {
  return Math.min(LET.length, Math.max(2, Number(it.opts) || 4));
}

function enumLines(it: ExamItem): number {
  return Math.max(1, Number(it.need) || enumKeys(it).length || 3);
}

/** Anything that moves a bubble or a box changes this signature. */
export function layoutSignature(ex: Pick<Exam, 'items'>): string {
  return ex.items
    .map((it) =>
      it.type === 'mc' ? `m${mcOpts(it)}` : it.type === 'enum' ? `e${enumLines(it)}` : it.type[0]
    )
    .join('');
}

export function examCode(ex: Pick<Exam, 'id' | 'items'>): { examBits: number; layoutBits: number } {
  return {
    examBits: fnv1a(ex.id) & ((1 << STRIP.examBits) - 1),
    layoutBits: fnv1a(layoutSignature(ex)) & ((1 << STRIP.layoutBits) - 1),
  };
}

function toBits(value: number, n: number): boolean[] {
  return Array.from({ length: n }, (_, i) => ((value >> (n - 1 - i)) & 1) === 1);
}

function fromBits(bits: boolean[]): number {
  return bits.reduce((v, b) => (v << 1) | (b ? 1 : 0), 0);
}

function checksum(data: boolean[]): number {
  let s = 0;
  data.forEach((b, i) => {
    if (b) s += (i % 7) + 1 + 3 * (i % 3);
  });
  return s & ((1 << STRIP.checkBits) - 1);
}

export function encodeStrip(examBits: number, layoutBits: number, page: number): boolean[] {
  const data = [
    ...toBits(examBits, STRIP.examBits),
    ...toBits(layoutBits, STRIP.layoutBits),
    ...toBits(page, STRIP.pageBits),
  ];
  return [...STRIP.start, ...data, ...toBits(checksum(data), STRIP.checkBits), ...STRIP.stop];
}

export function decodeStrip(
  cells: boolean[]
): { examBits: number; layoutBits: number; page: number } | null {
  if (cells.length !== STRIP_CELLS) return null;
  const s = STRIP.start.length;
  if (STRIP.start.some((b, i) => cells[i] !== b)) return null;
  if (STRIP.stop.some((b, i) => cells[STRIP_CELLS - STRIP.stop.length + i] !== b)) return null;
  const nData = STRIP.examBits + STRIP.layoutBits + STRIP.pageBits;
  const data = cells.slice(s, s + nData);
  const check = fromBits(cells.slice(s + nData, s + nData + STRIP.checkBits));
  if (check !== checksum(data)) return null;
  return {
    examBits: fromBits(data.slice(0, STRIP.examBits)),
    layoutBits: fromBits(data.slice(STRIP.examBits, STRIP.examBits + STRIP.layoutBits)),
    page: fromBits(data.slice(STRIP.examBits + STRIP.layoutBits)),
  };
}

export function stripCellCentre(i: number): Pt {
  return { x: STRIP_X + i * STRIP.cell + STRIP.cell / 2, y: STRIP.y + STRIP.cell / 2 };
}

// ---- Layout ----------------------------------------------------------------

function newPage(index: number): LayoutPage {
  return {
    index,
    items: [],
    bubbles: [],
    labels: [],
    fields: [
      { kind: 'name', label: 'Name', rect: HEADER.name },
      { kind: 'section', label: 'Grade and section', rect: HEADER.section },
      { kind: 'date', label: 'Date', rect: HEADER.date },
      { kind: 'score', label: 'Score', rect: HEADER.score },
    ],
    essays: [],
    strip: [],
  };
}

function bubbleLetters(it: ExamItem): string[] {
  return it.type === 'tf' ? ['T', 'F'] : LET.slice(0, mcOpts(it)).split('');
}

function isBubble(it: ExamItem): boolean {
  return it.type === 'mc' || it.type === 'tf';
}

export function layoutSheet(ex: Pick<Exam, 'id' | 'items'>): SheetLayout {
  const { examBits, layoutBits } = examCode(ex);
  const pages: LayoutPage[] = [newPage(0)];
  let page = pages[0];
  let y = ITEMS_TOP;

  const nextPage = () => {
    page = newPage(pages.length);
    pages.push(page);
    y = ITEMS_TOP;
  };
  const room = () => ITEMS_BOTTOM - y;

  const items = ex.items;
  let i = 0;
  while (i < items.length) {
    const it = items[i];

    if (isBubble(it)) {
      // A run of bubble items, laid out down each column, then across.
      let j = i;
      while (j < items.length && isBubble(items[j])) j++;
      const run = Array.from({ length: j - i }, (_, k) => i + k);
      const maxOpts = Math.max(...run.map((k) => bubbleLetters(items[k]).length));
      const colNeed = NUM_W + 1 + maxOpts * BUBBLE_PITCH + 3;
      const cols = Math.max(1, Math.min(4, Math.floor(FRAME.w / colNeed)));
      const colW = FRAME.w / cols;

      let rest = run;
      while (rest.length) {
        let rowsFit = Math.floor(room() / ROW_H);
        if (rowsFit < 1) {
          nextPage();
          rowsFit = Math.floor(room() / ROW_H);
        }
        const rows = Math.min(rowsFit, Math.ceil(rest.length / cols));
        const chunk = rest.slice(0, rows * cols);
        rest = rest.slice(chunk.length);
        chunk.forEach((itemIndex, k) => {
          const col = Math.floor(k / rows);
          const row = k % rows;
          const x0 = col * colW;
          const cy = y + row * ROW_H + ROW_H / 2;
          page.items.push(itemIndex);
          page.labels.push({ text: `${itemIndex + 1}.`, x: x0 + NUM_W, y: cy });
          bubbleLetters(items[itemIndex]).forEach((letter, b) => {
            page.bubbles.push({
              item: itemIndex,
              letter,
              cx: x0 + NUM_W + 1 + BUBBLE_R + 0.7 + b * BUBBLE_PITCH,
              cy,
              r: BUBBLE_R,
            });
          });
        });
        y += rows * ROW_H + BLOCK_GAP;
        if (rest.length) nextPage();
      }
      i = j;
      continue;
    }

    if (it.type === 'id') {
      // Identification answers sit two to a row.
      const pair = i + 1 < items.length && items[i + 1].type === 'id' ? [i, i + 1] : [i];
      const h = 9;
      if (room() < h) nextPage();
      pair.forEach((itemIndex, k) => {
        const x0 = k * (FRAME.w / 2);
        page.items.push(itemIndex);
        page.labels.push({ text: `${itemIndex + 1}.`, x: x0 + NUM_W, y: y + h / 2 });
        page.fields.push({
          kind: 'item',
          label: '',
          item: itemIndex,
          rect: { x: x0 + NUM_W + 2, y, w: FRAME.w / 2 - NUM_W - 6, h: h - 1 },
        });
      });
      y += h + BLOCK_GAP / 2;
      i += pair.length;
      continue;
    }

    if (it.type === 'enum') {
      const k = enumLines(it);
      const rows = Math.ceil(k / 2);
      const h = rows * 9;
      if (room() < h) nextPage();
      page.items.push(i);
      page.labels.push({ text: `${i + 1}.`, x: NUM_W, y: y + 4.5 });
      const lineW = (FRAME.w - NUM_W - 4) / 2;
      for (let s = 0; s < k; s++) {
        const col = s % 2;
        const row = Math.floor(s / 2);
        page.fields.push({
          kind: 'item',
          label: `${String.fromCharCode(97 + s)}.`,
          item: i,
          sub: s,
          rect: { x: NUM_W + 2 + col * lineW + 5, y: y + row * 9, w: lineW - 8, h: 8 },
        });
      }
      y += h + BLOCK_GAP;
      i++;
      continue;
    }

    // Essay: the question, then a box to write in.
    const h = 12 + 38;
    if (room() < h) nextPage();
    page.items.push(i);
    page.labels.push({ text: `${i + 1}.`, x: NUM_W, y: y + 3 });
    page.essays.push({ item: i, textRect: { x: NUM_W + 2, y, w: FRAME.w - NUM_W - 2, h: 11 } });
    page.fields.push({
      kind: 'item',
      label: '',
      item: i,
      rect: { x: NUM_W + 2, y: y + 12, w: FRAME.w - NUM_W - 2, h: 38 },
    });
    y += h + BLOCK_GAP;
    i++;
  }

  const overflow = pages.length > MAX_PAGES;
  pages.forEach((p) => {
    p.strip = encodeStrip(examBits, layoutBits, p.index % MAX_PAGES);
  });
  return { examBits, layoutBits, pages, overflow };
}

// ---- Boxes to cut out ------------------------------------------------------

function union(rects: MmRect[], pad: number): MmRect {
  const x0 = Math.min(...rects.map((r) => r.x)) - pad;
  const y0 = Math.min(...rects.map((r) => r.y)) - pad;
  const x1 = Math.max(...rects.map((r) => r.x + r.w)) + pad;
  const y1 = Math.max(...rects.map((r) => r.y + r.h)) + pad;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * The parts of a page photo the teacher sees: the student's name, and one box
 * per written answer (all of an enumeration's lines together), with a little
 * room above the line, where the writing sits.
 */
export function cropBoxes(page: LayoutPage): { name: MmRect; items: Array<[number, MmRect]> } {
  const byItem = new Map<number, MmRect[]>();
  for (const f of page.fields) {
    if (f.kind !== 'item' || f.item == null) continue;
    byItem.set(f.item, [...(byItem.get(f.item) || []), f.rect]);
  }
  const items: Array<[number, MmRect]> = [];
  for (const [item, rects] of byItem) {
    const r = union(rects, 1);
    items.push([item, { ...r, y: r.y - 1.5, h: r.h + 1.5 }]);
  }
  return { name: HEADER.name, items };
}
