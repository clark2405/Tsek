// @vitest-environment node
//
// The Rust core (core/, built to WebAssembly) must give the same answers as
// the TypeScript core on the same input. These tests run both on made-up
// sheet photos, keys and class results, and compare. Sheet reading is tested
// with the build the app ships (tsek_core.wasm); scoring and item analysis
// with the build that exposes them (tsek_core_analysis.wasm).
//
// Build the module first: npm run build:wasm. Without it these tests are
// skipped locally, and fail in CI.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { decideBubbles, readSheet, warpRect, type OmrResult } from '../omr';
import { auto, blankItem, examMax, norm, rescoreResult } from '../scoring';
import { layoutSheet } from '../sheetLayout';
import { choiceStats, itemStats, keyChecks, summary } from '../stats';
import type { Exam, ExamItem, ExamResult, ResultRow } from '../types';
import { loadCore, type TsekCore, type WasmRead } from '../wasm';
import { photo, resetNoise, rotateCorners, type Shade } from './helpers/fakePhoto';

const wasmFile = (name: string) => fileURLToPath(new URL(`../../wasm/${name}`, import.meta.url));
const built = existsSync(wasmFile('tsek_core.wasm')) && existsSync(wasmFile('tsek_core_analysis.wasm'));
if (!built && process.env.CI) {
  throw new Error('src/wasm/*.wasm is missing: run npm run build:wasm before the tests');
}

/** The app's build, for reading sheets. */
let core: TsekCore;
/** The build with scoring and item analysis. */
let full: TsekCore;
beforeAll(async () => {
  if (!built) return;
  core = await loadCore(readFileSync(wasmFile('tsek_core.wasm')));
  full = await loadCore(readFileSync(wasmFile('tsek_core_analysis.wasm')));
  expect(core.version()).toMatchObject({ analysis: false });
  expect(full.version()).toMatchObject({ analysis: true });
});

// ---- Helpers -------------------------------------------------------------------

let s = 7;
function rand(): number {
  s = (s * 48271) % 2147483647;
  return s / 2147483647;
}
function pick<T>(xs: readonly T[]): T {
  return xs[Math.floor(rand() * xs.length)];
}

function makeExam(items: ExamItem[], id = 'e_parity', lenient = true): Exam {
  return { id, title: 'Quiz', subject: '', section: '', lenient, at: 0, items };
}
const mc = (key: string, opts: number | string = 4): ExamItem => ({ ...blankItem('mc'), key, opts: opts as number });
const tf = (key: string): ExamItem => ({ ...blankItem('tf'), key });

function call<T>(req: Record<string, unknown>): T {
  return (req.op === 'decideBubbles' || req.op === 'layoutSheet' ? core : full).call<T>(req).json;
}

/** Same reading, field by field; darkness and the matrix to within rounding. */
function expectSameRead(ts: OmrResult, rs: WasmRead) {
  expect(rs.ok).toBe(ts.ok);
  if (!ts.ok || !rs.ok) {
    expect(rs).toEqual(ts);
    return;
  }
  expect(rs.page).toBe(ts.page);
  expect(rs.pageCount).toBe(ts.pageCount);
  expect(rs.layoutPage).toEqual(ts.layoutPage);
  rs.H.forEach((v, i) => expect(v).toBeCloseTo(ts.H[i], 9));
  expect(rs.answers.map((a) => [a.item, a.ans, a.flag])).toEqual(ts.answers.map((a) => [a.item, a.ans, a.flag]));
  rs.answers.forEach((a, i) => a.darkness.forEach((d, k) => expect(d).toBeCloseTo(ts.answers[i].darkness[k], 9)));
}

function readBoth(img: ReturnType<typeof photo>, exam: Exam) {
  const ts = readSheet(img, exam);
  const p = core.loadPhoto(img);
  try {
    const rs = core.readSheet(p, exam);
    return { ts, rs, p };
  } finally {
    core.freePhoto(p);
  }
}

// ---- Reading sheets --------------------------------------------------------------

const sheetExam = makeExam([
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
const sheetShades = new Map<number, Shade>([
  [0, { letters: ['B'] }],
  [1, { letters: ['C'] }],
  [2, { letters: ['D'] }],
  [3, { letters: ['A', 'D'] }],
  [4, { letters: ['E'] }],
  [5, { letters: ['T'] }],
  [6, { letters: ['T'] }],
  [7, { letters: ['F'], ink: 120 }],
  [10, { letters: ['C'] }],
  [11, { letters: ['D'] }],
]);
const base = [
  { x: 110, y: 130 },
  { x: 800, y: 110 },
  { x: 830, y: 1100 },
  { x: 80, y: 1080 },
];

describe.skipIf(!built)('Rust core reads sheets like the TypeScript core', () => {
  const page = () => layoutSheet(sheetExam).pages[0];

  it('a tilted photo, upside down, sideways and steep', () => {
    const cases = [
      photo(page(), sheetShades),
      photo(page(), sheetShades, { corners: rotateCorners(base, 2) }),
      photo(page(), sheetShades, {
        width: 1200,
        height: 900,
        corners: [
          { x: 1090, y: 70 },
          { x: 1110, y: 830 },
          { x: 80, y: 850 },
          { x: 110, y: 90 },
        ],
      }),
      photo(page(), sheetShades, {
        corners: [
          { x: 150, y: 60 },
          { x: 760, y: 90 },
          { x: 880, y: 1170 },
          { x: 20, y: 1150 },
        ],
        noise: 20,
      }),
    ];
    for (const img of cases) {
      const { ts, rs } = readBoth(img, sheetExam);
      expect(ts.ok).toBe(true);
      expectSameRead(ts, rs);
    }
  });

  it('the same failures: another exam, an older key, no sheet', () => {
    const img = photo(page(), sheetShades);
    for (const ex of [{ ...sheetExam, id: 'e_some_other_exam' }, { ...sheetExam, items: [...sheetExam.items, mc('A')] }]) {
      const { ts, rs } = readBoth(img, ex);
      expect(ts.ok).toBe(false);
      expectSameRead(ts, rs);
    }
    const blank = { width: 600, height: 800, data: new Uint8ClampedArray(600 * 800 * 4).fill(200) };
    const { ts, rs } = readBoth(blank, sheetExam);
    expectSameRead(ts, rs);
  });

  it('page 2 of a long exam', () => {
    const long = makeExam(Array.from({ length: 130 }, (_, i) => mc('ABCD'[i % 4])));
    const p2 = layoutSheet(long).pages[1];
    const img = photo(p2, new Map(p2.items.map((i) => [i, { letters: ['ABCD'[i % 4]] }])));
    const { ts, rs } = readBoth(img, long);
    expect(ts.ok && ts.page).toBe(1);
    expectSameRead(ts, rs);
  });

  it('random sheets: light marks, erasures, two marks, blanks, odd angles', () => {
    let read = 0;
    const flags = new Set<string>();
    for (let n = 0; n < 6; n++) {
      const items: ExamItem[] = Array.from({ length: 10 + Math.floor(rand() * 40) }, () =>
        rand() < 0.75 ? mc(pick([...'ABCDE']), pick([4, 4, 5])) : tf(pick([...'TF']))
      );
      const exam = makeExam(items, `e_rand_${n}`);
      const pg = layoutSheet(exam).pages[0];
      const shades = new Map<number, Shade>();
      for (const i of pg.items) {
        const letters = pg.bubbles.filter((b) => b.item === i).map((b) => b.letter);
        const r = rand();
        if (r < 0.1) continue; // blank
        if (r < 0.2) shades.set(i, { letters: [pick(letters), pick(letters)] });
        else shades.set(i, { letters: [pick(letters)], ink: pick([40, 70, 70, 110, 150, 190]) });
      }
      const jitter = () => (rand() - 0.5) * 120;
      const corners = rotateCorners(
        base.map((c) => ({ x: c.x + jitter(), y: c.y + jitter() })),
        Math.floor(rand() * 4)
      );
      resetNoise(1 + n);
      const img = photo(pg, shades, { corners, noise: 8 + rand() * 20 });
      const { ts, rs } = readBoth(img, exam);
      expectSameRead(ts, rs);
      if (ts.ok) {
        read++;
        ts.answers.forEach((a) => flags.add(a.flag));
      }
    }
    // Most photos must be readable, with every kind of outcome, for the comparison
    // to mean much. (One of these is skewed too far: both cores fail it alike.)
    expect(read).toBeGreaterThanOrEqual(5);
    expect([...flags].sort()).toEqual(['', 'multi', 'unclear']);
  });

  it('cuts out the same straightened boxes', () => {
    const img = photo(page(), sheetShades);
    const ts = readSheet(img, sheetExam);
    if (!ts.ok) throw new Error(ts.reason);
    const p = core.loadPhoto(img);
    try {
      for (const f of ts.layoutPage.fields) {
        const a = warpRect(img, ts.H, f.rect, 5);
        const b = core.warpRect(p, ts.H, f.rect, 5);
        expect([b.width, b.height]).toEqual([a.width, a.height]);
        expect(Array.from(b.data)).toEqual(Array.from(a.data));
      }
    } finally {
      core.freePhoto(p);
    }
  });

  it('decides bubbles the same way', () => {
    const L = ['A', 'B', 'C', 'D', 'E'];
    for (let n = 0; n < 2000; n++) {
      const k = 2 + Math.floor(rand() * 4);
      const v = Array.from({ length: k }, () => pick([0, 0, 0.01, 0.05, 0.09, 0.1, 0.12, 0.15, 0.2, 0.3, 0.5, 0.8]) * (0.8 + rand() * 0.4));
      expect(call({ op: 'decideBubbles', letters: L.slice(0, k), v })).toEqual(decideBubbles(L.slice(0, k), v));
    }
  });
});

// ---- Layout ------------------------------------------------------------------------

describe.skipIf(!built)('Rust core lays out sheets like the TypeScript core', () => {
  it('every item type, long runs, odd option counts and string fields', () => {
    const exams = [
      sheetExam,
      makeExam(Array.from({ length: 130 }, () => mc('A'))),
      makeExam([
        ...Array.from({ length: 40 }, () => mc('A')),
        ...Array.from({ length: 10 }, () => tf('T')),
        ...Array.from({ length: 5 }, () => ({ ...blankItem('id'), key: 'x' })),
        { ...blankItem('enum'), key: 'a, b, c', need: 3 },
        { ...blankItem('enum'), key: 'a; b; c; d; e', need: '' },
        { ...blankItem('enum'), key: '', need: '' },
        { ...blankItem('essay'), q: 'Why?', pts: 5 },
        ...Array.from({ length: 8 }, () => mc('A', 6)),
        mc('A', '8'),
        mc('A', 'x'),
        mc('A', 1),
        mc('A', 12),
      ]),
      makeExam(Array.from({ length: 9 }, () => ({ ...blankItem('essay'), q: 'Explain.' }))),
      makeExam([], 'e_empty'),
      makeExam([mc('A')], 'é-ñ-日本'),
    ];
    for (const ex of exams) {
      expect(call({ op: 'layoutSheet', exam: ex })).toEqual(JSON.parse(JSON.stringify(layoutSheet(ex))));
    }
  });
});

// ---- Scoring -----------------------------------------------------------------------

const answersPool = [
  '', ' ', 'a', 'A', 'b', 'B ', 'A,C', 'a c', 'AB', 'T', 't', 'True', 'tama', 'Totoo', 'MALI', 'false', 'x',
  'xylem', 'Xylem!', 'xylum', 'xlyem', 'phloem', 'Phloém', 'photosynthesis', 'photosinthesis', 'photo synthesis',
  'Ñiño', 'nino', 'café', 'cafe', 'xylem, phloem', 'phloem; xylem; root', 'xylem\nxylem', 'roots , stem',
  'mitochondria', 'mitocondria', 'mitochondrion', 'A\u3000B', '😀', '1', '01', 'Ⅳ', 'ß', 'İstanbul',
];
const itemsPool: ExamItem[] = [
  mc('A'),
  mc('b'),
  mc('C', 5),
  tf('T'),
  tf('mali'),
  tf(''),
  { ...blankItem('id'), key: 'xylem' },
  { ...blankItem('id'), key: 'photosynthesis|photo synthesis' },
  { ...blankItem('id'), key: 'Ñiño' },
  { ...blankItem('id'), key: 'mitochondria', pts: '2' as unknown as number },
  { ...blankItem('id'), key: '' },
  { ...blankItem('enum'), key: 'xylem, phloem, root', need: 2 },
  { ...blankItem('enum'), key: 'xylem; phloem', need: '' },
  { ...blankItem('enum'), key: 'stem\nleaf\nroot', need: '5', pts: 2 },
  { ...blankItem('enum'), key: '', need: '' },
  { ...blankItem('essay'), pts: 5 },
  { ...blankItem('essay'), pts: '' as unknown as number },
];

describe.skipIf(!built)('Rust core marks answers like the TypeScript core', () => {
  it('normalises text the same way', () => {
    for (const a of answersPool) expect(call({ op: 'norm', s: a })).toBe(norm(a));
  });

  it('marks every answer against every kind of key, strict and lenient', () => {
    for (const it of itemsPool) {
      for (const ans of answersPool) {
        for (const lenient of [false, true]) {
          for (const prev of [null, { ai: 3 }, { ai: 9 }, { ai: -1 }]) {
            const want = auto(it, ans, lenient, prev);
            expect(call({ op: 'auto', item: it, ans, lenient, prev })).toEqual(want);
          }
        }
      }
    }
  });

  it('re-marks a paper and totals it the same way', () => {
    const exam = makeExam(itemsPool, 'e_mix', true);
    expect(call({ op: 'examMax', exam })).toBe(examMax(exam));
    for (let n = 0; n < 50; n++) {
      const rows: ResultRow[] = exam.items.map(() => ({
        ans: pick(answersPool),
        earned: pick([0, 1, 2]),
        over: rand() < 0.15,
        flag: pick(['', '', 'unclear', 'near']) as ResultRow['flag'],
        ai: pick([null, null, 2, 4]),
      }));
      if (rand() < 0.3) rows.length = Math.floor(rand() * rows.length); // a paper with missing rows
      const result: ExamResult = { id: 'r', examId: exam.id, name: '', section: '', at: 0, rows, total: 0, max: 0 };
      const want = rescoreResult(exam, result);
      const got = call<{ rows: Array<{ kept?: true; earned?: number; flag?: string }>; total: number; max: number }>({
        op: 'rescore',
        exam,
        rows,
      });
      expect(got.total).toBe(want.total);
      expect(got.max).toBe(want.max);
      got.rows.forEach((r, i) => {
        if (r.kept) expect(want.rows[i]).toBe(rows[i]);
        else expect([r.earned, r.flag]).toEqual([want.rows[i].earned, want.rows[i].flag]);
      });
    }
  });
});

// ---- Class results and item analysis ----------------------------------------------

function classResults(exam: Exam, n: number, otherExam = 3): ExamResult[] {
  const out: ExamResult[] = [];
  for (let k = 0; k < n + otherExam; k++) {
    const ability = rand();
    const rows: ResultRow[] = exam.items.map((it) => {
      const right = rand() < 0.25 + ability * 0.7;
      let ans = '';
      if (it.type === 'tf') ans = right ? it.key : pick(['F', 'T', '', 'mali']);
      else if (it.type === 'mc') ans = right ? it.key : pick(['A', 'B', 'C', 'D', '', 'A,C', 'b']);
      else ans = right ? it.key : pick(answersPool);
      const s = auto(it, ans, exam.lenient, null);
      return { ans, earned: s.earned, flag: s.flag };
    });
    const total = rows.reduce((t, r) => t + r.earned, 0);
    out.push({ id: `r${k}`, examId: k < n ? exam.id : 'other', name: `S${k}`, section: '', at: 0, rows, total, max: 0 });
  }
  return out;
}

describe.skipIf(!built)('Rust core analyses a class like the TypeScript core', () => {
  const exam = makeExam([
    mc('B'),
    mc('C'),
    mc('A', 5),
    mc('D'),
    tf('T'),
    tf('F'),
    { ...blankItem('id'), key: 'xylem' },
    { ...blankItem('enum'), key: 'xylem, phloem, root', need: 2 },
    mc('A', 3),
    mc('B'),
  ]);

  it('summary, item stats, choices and key checks, for class sizes 0 to 45', () => {
    for (const n of [0, 1, 2, 5, 9, 10, 11, 23, 45]) {
      const rs = classResults(exam, n);
      expect(call({ op: 'summary', exam, results: rs })).toEqual(summary(exam, rs));
      const stats = itemStats(exam, rs).map(({ i, p, D, opts }) => ({ i, p, D, opts }));
      expect(call({ op: 'itemStats', exam, results: rs })).toEqual(stats);
      exam.items.forEach((_, i) => {
        expect(call({ op: 'choiceStats', exam, results: rs, i })).toEqual(choiceStats(exam, rs, i));
      });
      expect(call({ op: 'keyChecks', exam, results: rs })).toEqual(keyChecks(exam, rs));
    }
  });
});
