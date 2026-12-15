import { describe, expect, it } from 'vitest';
import { auto, blankItem } from '../scoring';
import { ANALYSIS_MIN, choiceStats, keyChecks } from '../stats';
import type { Exam, ExamResult } from '../types';

const exam: Exam = {
  id: 'e_an',
  title: 'Quiz',
  subject: '',
  section: '',
  lenient: false,
  at: 0,
  items: [
    { ...blankItem('mc'), key: 'B' }, // keyed wrong: the right answer is C
    { ...blankItem('mc'), key: 'A' },
    { ...blankItem('mc'), key: 'D' },
    { ...blankItem('mc'), key: 'A' },
    { ...blankItem('mc'), key: 'B' },
    { ...blankItem('tf'), key: 'T' },
    { ...blankItem('mc'), key: 'D' }, // hard, and two top students share a wrong C
    // 10 more items of rising difficulty, so totals track ability as on a real exam.
    ...Array.from({ length: 10 }, () => ({ ...blankItem('mc'), key: 'A' })),
  ],
};

/** 12 students, ability 0 (weakest) to 11 (strongest). */
function answersFor(ability: number): string[] {
  return [
    ability >= 6 ? 'C' : 'B', // strong students know it's C
    ability < 4 ? 'C' : 'A', // weak students fall for C; nobody picks B or D
    ability === 10 ? 'A' : ability < 3 ? 'B' : 'D', // one top student picks A
    ability >= 2 ? 'A' : 'C',
    ability >= 5 ? 'B' : 'A',
    ability >= 3 ? 'T' : 'F',
    ability === 11 ? 'D' : ability >= 9 ? 'C' : 'B',
    ...Array.from({ length: 10 }, (_, j) => (ability >= j + 1 ? 'A' : 'B')),
  ];
}

function results(n: number): ExamResult[] {
  return Array.from({ length: n }, (_, s) => {
    const ability = Math.round((s * 11) / Math.max(1, n - 1));
    const rows = answersFor(ability).map((ans, i) => {
      const r = auto(exam.items[i], ans, false, {});
      return { ans, earned: r.earned, flag: r.flag };
    });
    return {
      id: `r${s}`,
      examId: exam.id,
      name: `S${s}`,
      section: '',
      at: 0,
      rows,
      total: rows.reduce((t, r) => t + r.earned, 0),
      max: exam.items.length,
    };
  });
}

describe('key checks', () => {
  it('suggests the answer most top scorers agree on', () => {
    const checks = keyChecks(exam, results(16));
    expect(checks.find((c) => c.i === 0)).toMatchObject({ i: 0, suggest: 'C' });
    expect(checks.find((c) => c.i === 0)!.upShare).toBe(1);
  });

  it('leaves well-behaved items alone', () => {
    const flagged = keyChecks(exam, results(16)).map((c) => c.i);
    expect(flagged).not.toContain(1);
    expect(flagged).not.toContain(2);
    expect(flagged).not.toContain(5);
  });

  it("doesn't flag a hard item where a few top students share a wrong answer", () => {
    expect(keyChecks(exam, results(16)).map((c) => c.i)).not.toContain(6);
  });

  it('warns without a suggestion only when low scorers clearly did better', () => {
    const flagged = (n: number) => keyChecks(exam, results(n)).filter((c) => !c.suggest);
    // Item 4 (index 3): only the 2 weakest miss it, so D is positive: no warning.
    expect(flagged(16).map((c) => c.i)).not.toContain(3);
  });

  it('stays quiet until there are enough papers', () => {
    expect(keyChecks(exam, results(ANALYSIS_MIN - 1))).toEqual([]);
  });
});

describe('distractor analysis', () => {
  it('tags a shared misconception, unused choices, and a choice that fools top scorers', () => {
    const tags = (i: number) =>
      Object.fromEntries(choiceStats(exam, results(12), i)!.map((c) => [c.opt, c.tag]));
    expect(tags(1)).toEqual({ A: '', B: 'dead', C: 'pull', D: 'dead' });
    expect(tags(2).A).toBe('upper');
    expect(tags(2).D).toBe(''); // the key is never tagged
  });

  it('counts shares, top and bottom groups, and hides empty blank/multi rows', () => {
    const c = choiceStats(exam, results(12), 1)!;
    const C = c.find((x) => x.opt === 'C')!;
    expect(C.n).toBe(4);
    expect(C.share).toBeCloseTo(4 / 12);
    expect(C.loShare).toBe(1);
    expect(C.upShare).toBe(0);
    expect(c.map((x) => x.opt)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('only reports true/false counts, without tags, and nothing for written items', () => {
    const tf = choiceStats(exam, results(12), 5)!;
    expect(tf.map((x) => x.opt)).toEqual(['T', 'F']);
    expect(tf.every((x) => x.tag === '')).toBe(true);
    expect(choiceStats({ ...exam, items: [blankItem('id')] }, [], 0)).toBeNull();
  });

  it('has no tags with too few papers', () => {
    expect(choiceStats(exam, results(5), 1)!.every((x) => x.tag === '')).toBe(true);
  });
});
