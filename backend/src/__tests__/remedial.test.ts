import { describe, expect, it } from 'vitest';
import { remedialMessage, tidyDraft, type Draft } from '../remedial.ts';

const d = (items: Partial<Draft['items'][number]>[]): Draft => ({
  items: items.map((x) => ({ type: 'mc', competency: '', q: 'Q', choices: [], key: '', ...x })),
});

describe('tidyDraft', () => {
  it('keeps usable items in the app’s shape', () => {
    const out = tidyDraft(
      d([
        { type: 'mc', q: 'Which?', choices: ['a', 'b', 'c', 'd'], key: 'c' },
        { type: 'tf', q: 'True?', key: 'True' },
        { type: 'id', q: 'Name it', key: ' xylem ' },
      ]),
      10
    );
    expect(out).toEqual([
      expect.objectContaining({ type: 'mc', key: 'C', choices: ['a', 'b', 'c', 'd'], opts: 4, pts: 1 }),
      expect.objectContaining({ type: 'tf', key: 'T', choices: [] }),
      expect.objectContaining({ type: 'id', key: 'xylem' }),
    ]);
  });

  it('finds the letter when the key is written out, and drops broken items', () => {
    const out = tidyDraft(
      d([
        { type: 'mc', choices: ['Roots', 'Stem', 'Leaf'], key: 'stem' },
        { type: 'mc', choices: ['Only one'], key: 'A' },
        { type: 'mc', choices: ['a', 'b'], key: 'D' },
        { type: 'tf', key: 'maybe' },
        { type: 'id', key: '' },
        { type: 'id', q: '  ', key: 'x' },
      ]),
      10
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ key: 'B', opts: 3 });
  });

  it('stops at the number asked for', () => {
    expect(tidyDraft(d(Array(8).fill({ type: 'tf', key: 'F' })), 3)).toHaveLength(3);
  });
});

describe('remedialMessage', () => {
  it('lists each hard item with how many got it right', () => {
    const text = remedialMessage({
      subject: 'Science 6',
      title: 'Quiz 1',
      count: 5,
      items: [{ type: 'mc', q: 'Which part?', key: 'B', choices: ['Stem', 'Roots'], competency: 'Plant parts', percent: 40 }],
    });
    expect(text).toContain('Test: Science 6, Quiz 1.');
    expect(text).toContain('1. (40% got it right) Competency: Plant parts. Question: Which part? Choices: A. Stem; B. Roots. Answer: B.');
    expect(text).toContain('Write 5 new items.');
  });
});
