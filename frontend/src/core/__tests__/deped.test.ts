// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  classRecord,
  itemAnalysis,
  itemRanges,
  mpsReport,
  nameKey,
  tableOfSpecs,
  toTSV,
  transmute,
  WEIGHT_PRESETS,
} from '../deped';
import type { Exam, ExamItem, ExamResult } from '../types';

const mc = (extra: Partial<ExamItem> = {}): ExamItem => ({ type: 'mc', key: 'A', pts: 1, opts: 4, need: 1, q: '', rubric: '', ...extra });
const exam = (id: string, items: ExamItem[], extra: Partial<Exam> = {}): Exam => ({
  id, title: id, subject: 'Science', section: '6-A', lenient: true, at: 1, items, ...extra,
});
let seq = 0;
const paper = (examId: string, name: string, earned: number[], section = '6-A'): ExamResult => ({
  id: `r${seq++}`, examId, name, section, at: 1,
  rows: earned.map((e) => ({ ans: '', earned: e })),
  total: earned.reduce((a, b) => a + b, 0),
  max: 0,
});

describe('transmute (DepEd Order No. 8, s. 2015)', () => {
  // Every row of the printed table: [lowest initial grade, transmuted grade].
  const table: Array<[number, number]> = [
    [100, 100], [98.4, 99], [96.8, 98], [95.2, 97], [93.6, 96], [92.0, 95], [90.4, 94], [88.8, 93],
    [87.2, 92], [85.6, 91], [84.0, 90], [82.4, 89], [80.8, 88], [79.2, 87], [77.6, 86], [76.0, 85],
    [74.4, 84], [72.8, 83], [71.2, 82], [69.6, 81], [68.0, 80], [66.4, 79], [64.8, 78], [63.2, 77],
    [61.6, 76], [60.0, 75], [56.0, 74], [52.0, 73], [48.0, 72], [44.0, 71], [40.0, 70], [36.0, 69],
    [32.0, 68], [28.0, 67], [24.0, 66], [20.0, 65], [16.0, 64], [12.0, 63], [8.0, 62], [4.0, 61], [0, 60],
  ];
  it('matches each row of the table at its lowest grade and just below', () => {
    for (const [low, grade] of table) {
      expect(transmute(low), `${low}`).toBe(grade);
      if (low > 0) expect(transmute(Math.round((low - 0.01) * 100) / 100), `${low - 0.01}`).toBe(grade - 1);
    }
  });
  it('treats 99.99 as 99 and keeps out-of-range grades in bounds', () => {
    expect(transmute(99.99)).toBe(99);
    expect(transmute(120)).toBe(100);
    expect(transmute(-5)).toBe(60);
  });
});

describe('mpsReport', () => {
  it('computes the MPS for each section and overall', () => {
    const ex = exam('q1', Array.from({ length: 10 }, () => mc()));
    const rs = [
      paper('q1', 'Ana', [1, 1, 1, 1, 1, 1, 1, 1, 0, 0], '6-A'), // 8
      paper('q1', 'Ben', [1, 1, 1, 1, 1, 1, 0, 0, 0, 0], '6-A'), // 6
      paper('q1', 'Cara', [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], '6-B'), // 10
    ];
    const { rows, all } = mpsReport(ex, rs);
    expect(rows.map((r) => [r.section, r.n, r.mean, r.mps, r.level])).toEqual([
      ['6-A', 2, 7, 70, 'Moving towards mastery'],
      ['6-B', 1, 10, 100, 'Mastered'],
    ]);
    expect(all).toMatchObject({ n: 3, totalScore: 24, mean: 8, mps: 80, highest: 10, lowest: 6, passed: 2, hps: 10 });
  });

  it('is empty with no papers', () => {
    expect(mpsReport(exam('q1', [mc()]), [])).toEqual({ rows: [], all: null });
  });
});

describe('itemAnalysis', () => {
  const ex = exam('q1', [
    mc({ competency: 'Describe plant parts' }),
    mc({ competency: 'Describe plant parts' }),
    mc({ competency: 'Explain photosynthesis' }),
    { type: 'essay', key: '', pts: 4, opts: 4, need: 1, q: '', rubric: '', competency: 'Explain photosynthesis' },
  ]);
  const rs = [
    paper('q1', 'A', [1, 1, 0, 2]),
    paper('q1', 'B', [1, 0, 0, 1]),
    paper('q1', 'C', [1, 1, 1, 4]),
    paper('q1', 'D', [1, 1, 0, 0]),
  ];
  const { items, competencies } = itemAnalysis(ex, rs);

  it('counts who got each item right', () => {
    expect(items.map((r) => [r.n, r.correct, r.percent])).toEqual([
      [1, 4, 100],
      [2, 3, 75],
      [3, 1, 25],
      [4, 1, 43.75], // 7 of 16 points
    ]);
  });

  it('lists competencies weakest first, weighting by points', () => {
    expect(competencies.map((c) => [c.competency, c.items, c.percent, c.leastMastered])).toEqual([
      ['Explain photosynthesis', [3, 4], 40, true], // 8 of 20 points
      ['Describe plant parts', [1, 2], 87.5, false],
    ]);
  });
});

describe('classRecord', () => {
  const sci = WEIGHT_PRESETS.find((p) => p.id === 'scimath')!.weights;
  const pts = (n: number) => Array.from({ length: n }, () => mc());
  const exams = [
    exam('w1', pts(20), { component: 'ww', at: 1 }),
    exam('w2', pts(20), { component: 'ww', at: 2 }),
    exam('w3', pts(10), { component: 'ww', at: 3 }),
    exam('p1', pts(50), { component: 'pt', at: 4 }),
    exam('p2', pts(50), { component: 'pt', at: 5 }),
    exam('qa', pts(50), { component: 'qa', at: 6 }),
  ];
  const score = (examId: string, name: string, total: number): ExamResult => ({
    id: `r${seq++}`, examId, name, section: '6-A', at: 1, rows: [], total, max: 0,
  });
  const results = [
    score('w1', 'Juan Dela Cruz', 18), score('w2', 'juan dela cruz', 15), score('w3', 'Dela Cruz, Juan', 8),
    score('p1', 'Juan Dela Cruz', 40), score('p2', 'Juan Dela Cruz', 45), score('qa', 'Juan Dela Cruz', 35),
    score('w1', 'Maria Santos', 20), score('qa', 'Maria Santos', 50),
  ];

  it('weights and transmutes as the class record does', () => {
    const rec = classRecord(exams, results, sci);
    const juan = rec.students.find((s) => s.name === 'Juan Dela Cruz')!;
    // WW 41/50 = 82.00 → ×40% = 32.80; PT 85/100 = 85.00 → 34.00; QA 35/50 = 70.00 → 14.00
    expect(juan.parts.ww).toEqual({ scores: [18, 15, 8], total: 41, ps: 82, ws: 32.8 });
    expect(juan.parts.pt).toMatchObject({ total: 85, ps: 85, ws: 34 });
    expect(juan.parts.qa).toMatchObject({ total: 35, ps: 70, ws: 14 });
    expect(juan.initialGrade).toBe(80.8);
    expect(juan.quarterlyGrade).toBe(88);
    expect(juan.missing).toBe(0);
  });

  it('counts a missing paper as zero and says so', () => {
    const maria = classRecord(exams, results, sci).students.find((s) => s.name === 'Maria Santos')!;
    expect(maria.parts.ww.scores).toEqual([20, null, null]);
    expect(maria.missing).toBe(4);
    // WW 20/50 = 40 → 16; PT 0 → 0; QA 100 → 20; IG 36 → 69
    expect(maria.initialGrade).toBe(36);
    expect(maria.quarterlyGrade).toBe(69);
  });

  it('gives no grade until every weighted component has an exam', () => {
    const rec = classRecord(exams.filter((e) => e.component !== 'pt'), results, sci);
    expect(rec.missingComponents).toEqual(['pt']);
    expect(rec.students[0]?.initialGrade).toBeNull();
    expect(rec.students[0]?.parts.ww.ps).not.toBeNull();
  });

  it('has weights that add up to 100 in every preset', () => {
    for (const p of WEIGHT_PRESETS) expect(p.weights.ww + p.weights.pt + p.weights.qa, p.id).toBe(100);
  });
});

describe('nameKey', () => {
  it('matches a name however it is written', () => {
    expect(nameKey('Dela Cruz, Juan')).toBe(nameKey('juan  dela cruz'));
    expect(nameKey('Peña, José')).toBe(nameKey('Jose Pena'));
    expect(nameKey('Ana Reyes')).not.toBe(nameKey('Ana Reyes Jr'));
  });
});

describe('tableOfSpecs', () => {
  it('counts items per competency and level', () => {
    const ex = exam('q1', [
      mc({ competency: 'A', level: 'remember' }),
      mc({ competency: 'A', level: 'remember' }),
      mc({ competency: 'B', level: 'apply' }),
      mc({ competency: 'A', level: 'understand' }),
    ]);
    const { rows, total } = tableOfSpecs(ex);
    expect(rows.map((r) => [r.competency, r.count, r.percent, r.byLevel.remember, r.byLevel.understand])).toEqual([
      ['A', 3, 75, [1, 2], [4]],
      ['B', 1, 25, [], []],
    ]);
    expect(total).toMatchObject({ count: 4, points: 4, percent: 100 });
    expect(total.byLevel.apply).toEqual([3]);
  });
});

describe('helpers', () => {
  it('writes item numbers as ranges', () => {
    expect(itemRanges([1, 2, 3, 5, 8, 9, 10])).toBe('1–3, 5, 8–10');
    expect(itemRanges([])).toBe('');
  });
  it('makes paste-ready tables without stray tabs', () => {
    expect(toTSV([['Name', 'Score'], ['Ana\tReyes', 9], ['Ben', null]])).toBe('Name\tScore\nAna Reyes\t9\nBen\t');
  });
});
