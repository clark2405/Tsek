import { describe, expect, it } from 'vitest';
import { listFor, matchName, noPaperYet, parseClassList } from '../roster';

const LIST = [
  'DELA CRUZ, Juan Miguel S.',
  'Santos, Ana Marie',
  'Santos, Andrea',
  'Reyes, José',
  'Garcia, Juan',
];

describe('parseClassList', () => {
  it('reads a pasted spreadsheet with LRN, numbering, sex and headings', () => {
    const text = [
      'No.\tLRN\tLearner’s Name\tSex',
      'BOYS',
      '1\t123456789012\tDELA CRUZ, Juan Miguel S.\tM',
      '2\t123456789013\tReyes, José\tM',
      'GIRLS',
      '3.  Santos, Ana Marie',
      '',
      'Santos, Ana Marie',
    ].join('\n');
    expect(parseClassList(text)).toEqual(['DELA CRUZ, Juan Miguel S.', 'Reyes, José', 'Santos, Ana Marie']);
  });
});

describe('matchName', () => {
  it('finds the same learner whatever the order, case and accents', () => {
    expect(matchName('juan miguel s dela cruz', LIST)).toEqual({ name: LIST[0], exact: true });
    expect(matchName('Jose Reyes', LIST)).toEqual({ name: 'Reyes, José', exact: true });
  });

  it('matches a shorter or misspelled name to one learner', () => {
    expect(matchName('Juan Dela Cruz', LIST)).toEqual({ name: LIST[0], exact: false });
    expect(matchName('Juan Delacruz', LIST)).toEqual({ name: LIST[0], exact: false });
    expect(matchName('Ana Santos', LIST)).toEqual({ name: 'Santos, Ana Marie', exact: false });
    expect(matchName('Andrea Santoz', LIST)).toEqual({ name: 'Santos, Andrea', exact: false });
    expect(matchName('J. Reyes', LIST)).toEqual({ name: 'Reyes, José', exact: false });
  });

  it('does not guess when two learners fit or nothing fits', () => {
    expect(matchName('Juan', LIST)).toBeNull();
    expect(matchName('Santos', LIST)).toBeNull();
    expect(matchName('Pedro Penduko', LIST)).toBeNull();
    expect(matchName('', LIST)).toBeNull();
  });
});

describe('class list helpers', () => {
  it('finds the list for a section', () => {
    const lists = [{ id: 'c1', section: '6 - Sampaguita', names: LIST, at: 1 }];
    expect(listFor(lists, ' 6 - sampaguita ')?.id).toBe('c1');
    expect(listFor(lists, '')).toBeUndefined();
  });

  it('lists learners with no paper yet', () => {
    expect(noPaperYet(LIST, ['Juan Dela Cruz', 'Jose Reyes', 'Juan Garcia'])).toEqual([
      'Santos, Ana Marie',
      'Santos, Andrea',
    ]);
  });
});
