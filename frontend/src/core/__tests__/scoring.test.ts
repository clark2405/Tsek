// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  acceptIntoKey,
  auto,
  blankItem,
  buildSheetPrompt,
  close,
  enumKeys,
  examMax,
  itemMax,
  lev,
  makeReview,
  mergeScanPage,
  nearly,
  norm,
  parseKeyPaste,
  parseSheetJSON,
  removeItemAt,
  rescore,
  reviewFromScan,
  tfv,
  variant,
  wantsPage,
} from '../scoring';
import {
  diffLabel,
  discLabel,
  itemStats,
  MASTERY,
  mpsTone,
  resultsCSV,
  resultsTSV,
  summary,
} from '../stats';
import { questionnaireHTML, sheetHTML } from '../sheet';
import { layoutSheet } from '../sheetLayout';
import { createSampleExam } from '../sample';
import type { Exam, ExamItem, ExamResult } from '../types';

function makeExam(items: ExamItem[], lenient = true): Exam {
  return {
    id: 'ex1',
    title: 'Science 6 <Quiz>',
    subject: 'Science',
    section: '6 - Sampaguita',
    lenient,
    at: 1700000000000,
    items,
  };
}

describe('normalization and TF helpers', () => {
  it('normalizes accents, combining diacritics, punctuation, and casing', () => {
    expect(norm('  El Niño!!  ')).toBe('el nino');
    expect(norm('Photosynthésis.')).toBe('photosynthesis');
  });

  it('recognizes English and Filipino true/false answers', () => {
    expect(tfv('T')).toBe('T');
    expect(tfv('True')).toBe('T');
    expect(tfv('tama')).toBe('T');
    expect(tfv('TOTOO')).toBe('T');
    expect(tfv('F')).toBe('F');
    expect(tfv('False')).toBe('F');
    expect(tfv('mali')).toBe('F');
    expect(tfv('maybe')).toBe('');
  });
});

describe('auto() scoring across all 5 question types', () => {
  it('scores multiple choice and flags multi-marked answers', () => {
    const mc: ExamItem = { ...blankItem('mc'), key: 'B', pts: 2 };
    expect(auto(mc, 'b', true)).toEqual({ earned: 2, flag: '' });
    expect(auto(mc, 'A', true)).toEqual({ earned: 0, flag: '' });
    expect(auto(mc, '', true)).toEqual({ earned: 0, flag: '' });
    expect(auto(mc, 'A,C', true)).toEqual({ earned: 0, flag: 'multi' });
  });

  it('scores true/false including Filipino equivalents', () => {
    const tf: ExamItem = { ...blankItem('tf'), key: 'T', pts: 1 };
    expect(auto(tf, 'tama', false)).toEqual({ earned: 1, flag: '' });
    expect(auto(tf, 'totoo', false)).toEqual({ earned: 1, flag: '' });
    expect(auto(tf, 'mali', false)).toEqual({ earned: 0, flag: '' });
    expect(auto(tf, '', false)).toEqual({ earned: 0, flag: '' });
  });

  it('scores identification with pipe-separated alternates', () => {
    const idItem: ExamItem = { ...blankItem('id'), key: 'stomata | stoma', pts: 2 };
    expect(auto(idItem, 'Stoma', false)).toEqual({ earned: 2, flag: '' });
    expect(auto(idItem, 'STOMATA', false)).toEqual({ earned: 2, flag: '' });
    expect(auto(idItem, 'leaf', false)).toEqual({ earned: 0, flag: '' });
  });

  it('applies lenient spelling rules based on word length', () => {
    expect(lev('kitten', 'sitting')).toBe(3);
    expect(close('leaf', 'leef')).toBe(false); // length < 5 never fuzzy matches
    expect(close('petal', 'petel')).toBe(true); // length 5-8 allows 1 edit
    expect(close('petal', 'ptl')).toBe(false); // 2 edits not allowed for len 5-8
    expect(close('photosynthesis', 'fotosynthesis')).toBe(true); // length >= 9 allows 2 edits (ph -> f = 2)
    expect(close('photosynthesis', 'fotosyntesis')).toBe(false); // 3 edits exceeds limit of 2

    const shortId: ExamItem = { ...blankItem('id'), key: 'atom', pts: 1 };
    expect(auto(shortId, 'atam', true)).toEqual({ earned: 0, flag: '' });

    const medId: ExamItem = { ...blankItem('id'), key: 'chlorophyll', pts: 2 };
    // Close answers wait for the teacher, and count once accepted.
    expect(auto(medId, 'chlorophyl', true)).toEqual({ earned: 0, flag: 'near' });
    expect(auto(medId, 'chlorophyl', true, null, { acceptNear: true })).toEqual({
      earned: 2,
      flag: 'near',
    });
    expect(auto(medId, 'chlorophyl', false)).toEqual({ earned: 0, flag: '' });
  });

  it('scores enumeration with need cap, duplicate rejection, and lenient matching', () => {
    const enumItem: ExamItem = {
      ...blankItem('enum'),
      key: 'petal\nsepal\nstamen\npistil',
      need: 3,
      pts: 2,
    };
    expect(enumKeys(enumItem)).toEqual(['petal', 'sepal', 'stamen', 'pistil']);
    expect(itemMax(enumItem)).toBe(6);

    // Duplicate answers should not double-count
    expect(auto(enumItem, 'petal, petal, sepal', true)).toEqual({ earned: 4, flag: '' });
    // Cap at need=3 even if 4 listed
    expect(auto(enumItem, 'petal, sepal, stamen, pistil', true)).toEqual({ earned: 6, flag: '' });
    // Lenient close spelling flags 'near'
    expect(auto(enumItem, 'petel; sepul', true)).toEqual({ earned: 0, flag: 'near' });
    expect(auto(enumItem, 'petal; sepul', true)).toEqual({ earned: 2, flag: 'near' });
    expect(auto(enumItem, 'petel; sepul', true, null, { acceptNear: true })).toEqual({
      earned: 4,
      flag: 'near',
    });
    expect(auto(enumItem, 'petel; sepul', false)).toEqual({ earned: 0, flag: '' });
  });

  it('never takes marks off for spaces or hyphens', () => {
    const it1: ExamItem = { ...blankItem('id'), key: 'carbon dioxide', pts: 1 };
    expect(auto(it1, 'carbondioxide', false)).toEqual({ earned: 1, flag: '' });
    const it2: ExamItem = { ...blankItem('id'), key: 'mag-aaral', pts: 1 };
    expect(auto(it2, 'mag aaral', false)).toEqual({ earned: 1, flag: '' });
    expect(auto(it2, 'magaaral', false)).toEqual({ earned: 1, flag: '' });
  });

  it('treats ñ and accents as the same letter', () => {
    const it1: ExamItem = { ...blankItem('id'), key: 'Niño', pts: 1 };
    expect(auto(it1, 'nino', false)).toEqual({ earned: 1, flag: '' });
    const it2: ExamItem = { ...blankItem('id'), key: 'pagbása', pts: 1 };
    expect(auto(it2, 'PAGBASA', false)).toEqual({ earned: 1, flag: '' });
  });

  it('asks about Filipino spelling variants', () => {
    expect(variant('kuwento')).toBe(variant('kwento'));
    expect(variant('Diyos')).toBe(variant('Dios'));
    expect(variant('familia')).toBe(variant('pamilya'));
    expect(nearly(norm('computer'), norm('kompyuter'))).toBe(true);
    expect(variant('calle')).toBe(variant('kalye'));
    expect(variant('babae')).toBe(variant('babai'));
    expect(variant('tsokolate')).toBe(variant('chocolate'));
    expect(nearly(norm('Diyos'), norm('Dios'))).toBe(true);
    expect(nearly(norm('ugat'), norm('dahon'))).toBe(false);
    const it1: ExamItem = { ...blankItem('id'), key: 'kuwento', pts: 1 };
    expect(auto(it1, 'kwento', true)).toEqual({ earned: 0, flag: 'near' });
    expect(auto(it1, 'kwento', false)).toEqual({ earned: 0, flag: '' });
  });

  it('accepts alternates in an enumeration key', () => {
    const en: ExamItem = { ...blankItem('enum'), key: 'petal|petals\nsepal', pts: 1 };
    expect(itemMax(en)).toBe(2);
    expect(auto(en, 'petals, sepal', false)).toEqual({ earned: 2, flag: '' });
  });

  it('adds a close answer to the key for everyone', () => {
    const id: ExamItem = { ...blankItem('id'), key: 'chlorophyll', pts: 1 };
    const key = acceptIntoKey(id, ' chlorophyl ');
    expect(key).toBe('chlorophyll|chlorophyl');
    expect(auto({ ...id, key }, 'Chlorophyl', true)).toEqual({ earned: 1, flag: '' });
    // Already accepted: no change.
    expect(acceptIntoKey({ ...id, key }, 'chlorophyl')).toBe(key);

    const en: ExamItem = { ...blankItem('enum'), key: 'petal\nsepal\nstamen', pts: 1 };
    const enKey = acceptIntoKey(en, 'petal, sepul, stamin');
    expect(enKey).toBe('petal\nsepal|sepul\nstamen|stamin');
    expect(auto({ ...en, key: enKey }, 'petal, sepul, stamin', true)).toEqual({
      earned: 3,
      flag: '',
    });
  });

  it('scores essays from AI suggestion clamped to [0, max]', () => {
    const essay: ExamItem = { ...blankItem('essay'), pts: 5, q: 'Why?', rubric: 'Clear' };
    expect(auto(essay, 'Because', true, { ai: 4 })).toEqual({ earned: 4, flag: 'ai' });
    expect(auto(essay, 'Because', true, { ai: 9 })).toEqual({ earned: 5, flag: 'ai' });
    expect(auto(essay, 'Because', true, { ai: -2 })).toEqual({ earned: 0, flag: 'ai' });
    expect(auto(essay, 'Because', true, { ai: null })).toEqual({ earned: 0, flag: '' });
  });
});

describe('rescore() preserves hand-changed marks and unclear flags', () => {
  it('re-marks non-overridden rows when key changes while keeping over=true marks', () => {
    const ex = makeExam([
      { ...blankItem('mc'), key: 'A', pts: 1 },
      { ...blankItem('mc'), key: 'B', pts: 1 },
      { ...blankItem('id'), key: 'chlorophyll', pts: 2 },
    ]);

    const initialResults: ExamResult[] = [
      {
        id: 'r1',
        examId: 'ex1',
        name: 'Andrea',
        section: '6 - Sampaguita',
        at: 1,
        rows: [
          { ans: 'B', earned: 0, over: false, flag: '' },
          { ans: 'A', earned: 1, over: true, flag: '' }, // hand-flipped to right!
          { ans: 'chlorophyl', earned: 2, over: false, flag: 'unclear' },
        ],
        total: 3,
        max: 4,
      },
      {
        id: 'r2',
        examId: 'other-exam',
        name: 'Miguel',
        section: '6 - Sampaguita',
        at: 1,
        rows: [{ ans: 'A', earned: 1 }],
        total: 1,
        max: 1,
      },
    ];

    // Teacher fixes item 1 key from A to B and turns lenient off
    const updatedExam: Exam = {
      ...ex,
      lenient: false,
      items: [
        { ...ex.items[0], key: 'B' },
        ex.items[1],
        ex.items[2],
      ],
    };

    const { results, updated } = rescore(updatedExam, initialResults);
    expect(updated).toHaveLength(1);
    expect(results[1].total).toBe(1); // untouched exam result

    const r1 = results[0];
    expect(r1.rows[0]).toMatchObject({ ans: 'B', earned: 1, flag: '' }); // re-marked right
    expect(r1.rows[1]).toMatchObject({ ans: 'A', earned: 1, over: true }); // kept hand override
    expect(r1.rows[2]).toMatchObject({ earned: 0, flag: 'unclear' }); // lenient off -> 0, unclear kept
    expect(r1.total).toBe(2);
    expect(r1.max).toBe(4);
  });
});

describe('removeItemAt() keeps saved answers on the right items', () => {
  it('drops the deleted item from every paper of that exam before re-marking', () => {
    const ex = makeExam([
      { ...blankItem('mc'), key: 'A' },
      { ...blankItem('mc'), key: 'B' },
      { ...blankItem('mc'), key: 'C' },
    ]);
    const results: ExamResult[] = [
      {
        id: 'r1',
        examId: 'ex1',
        name: 'Andrea',
        section: '',
        at: 1,
        rows: [
          { ans: 'A', earned: 1 },
          { ans: 'D', earned: 1, over: true }, // teacher marked this one right by hand
          { ans: 'C', earned: 1 },
        ],
        total: 3,
        max: 3,
      },
      {
        id: 'r2',
        examId: 'other-exam',
        name: 'Miguel',
        section: '',
        at: 1,
        rows: [{ ans: 'A', earned: 1 }, { ans: 'B', earned: 1 }],
        total: 2,
        max: 2,
      },
    ];

    const out = removeItemAt(ex, results, 0);

    expect(out.exam.items.map((it) => it.key)).toEqual(['B', 'C']);
    const r1 = out.results[0];
    expect(r1.rows.map((r) => r.ans)).toEqual(['D', 'C']);
    expect(r1.rows[0]).toMatchObject({ earned: 1, over: true }); // hand mark stays on its item
    expect(r1.total).toBe(2);
    expect(r1.max).toBe(2);
    expect(out.results[1]).toBe(results[1]); // other exams untouched
  });
});

describe('summary(), DepEd mastery levels, and itemStats()', () => {
  it('returns null when exam has no results', () => {
    const ex = makeExam([{ ...blankItem('mc'), key: 'A' }]);
    expect(summary(ex, [])).toBeNull();
  });

  it('computes mean, SD, MPS, pass count, and all 7 DepEd mastery thresholds', () => {
    const ex = makeExam([{ ...blankItem('mc'), key: 'A', pts: 100 }]);
    const makeRes = (score: number): ExamResult => ({
      id: `r${score}`,
      examId: 'ex1',
      name: `S${score}`,
      section: '',
      at: 1,
      rows: [{ ans: 'A', earned: score }],
      total: score,
      max: 100,
    });

    for (const [threshold, label] of MASTERY) {
      const s = summary(ex, [makeRes(threshold)]);
      expect(s?.lvl).toBe(label);
    }

    const s = summary(ex, [makeRes(60), makeRes(80), makeRes(100)]);
    expect(s).not.toBeNull();
    expect(s!.n).toBe(3);
    expect(s!.mean).toBeCloseTo(80);
    expect(s!.mps).toBeCloseTo(80);
    expect(s!.hi).toBe(100);
    expect(s!.lo).toBe(60);
    expect(s!.pass).toBe(2); // 80 and 100 >= 75%
    expect(s!.sd).toBeCloseTo(Math.sqrt((400 + 0 + 400) / 3));
    expect(mpsTone(80)).toBe('mint');
    expect(mpsTone(60)).toBe('');
    expect(mpsTone(40)).toBe('warn');
  });

  it('computes difficulty index p, upper/lower 27% discrimination D, and option counts', () => {
    const ex = makeExam([
      { ...blankItem('mc'), key: 'A' },
      { ...blankItem('tf'), key: 'T' },
    ]);
    // 10 students -> k = round(10 * 0.27) = 3 upper, 3 lower
    const scores: Array<[number, string, string]> = [
      [2, 'A', 'T'],
      [2, 'A', 'T'],
      [2, 'A', 'T'],
      [1, 'A', 'F'],
      [1, 'B', 'T'],
      [1, 'A', 'F'],
      [1, 'B', 'T'],
      [0, 'B', 'F'],
      [0, 'C', 'F'],
      [0, '', ''],
    ];
    const rs: ExamResult[] = scores.map(([tot, a1, a2], idx) => ({
      id: `r${idx}`,
      examId: 'ex1',
      name: `Student ${idx}`,
      section: '',
      at: 1,
      rows: [
        { ans: a1, earned: a1 === 'A' ? 1 : 0 },
        { ans: a2, earned: a2 === 'T' ? 1 : 0 },
      ],
      total: tot,
      max: 2,
    }));

    const stats = itemStats(ex, rs);
    // Item 1: 5/10 got A -> p = 0.5; top 3 all got 1, bottom 3 all got 0 -> D = 1.0
    expect(stats[0].p).toBeCloseTo(0.5);
    expect(stats[0].D).toBeCloseTo(1.0);
    expect(stats[0].opts).toEqual({ A: 5, B: 3, C: 1, blank: 1 });
    expect(diffLabel(stats[0].p)).toEqual(['Average', 'mint']);
    expect(discLabel(stats[0].D)).toEqual(['Discriminates well', 'mint']);

    // Item 2: TF option counts normalize blanks
    expect(stats[1].opts).toEqual({ T: 5, F: 4, blank: 1 });
  });
});

describe('key paste, prompt, review, exports, sample, and sheetHTML', () => {
  it('parses pasted MC and TF keys', () => {
    const mcItems = parseKeyPaste('BCAD E');
    expect(mcItems).toHaveLength(5);
    expect(mcItems[4].type).toBe('mc');
    expect(mcItems[4].opts).toBe(5);

    const tfItems = parseKeyPaste('TFTFT');
    expect(tfItems).toHaveLength(5);
    expect(tfItems.every((it) => it.type === 'tf')).toBe(true);
  });

  it('builds prompt, parses JSON, and creates review draft', () => {
    const ex = makeExam([
      { ...blankItem('mc'), key: 'B' },
      { ...blankItem('essay'), pts: 5, q: 'Explain', rubric: 'Clarity' },
    ]);
    const prompt = buildSheetPrompt(ex);
    expect(prompt).toContain('1: multiple choice, options A/B/C/D');
    expect(prompt).toContain('2: essay worth 5 points.');

    const parsed = parseSheetJSON('```json\n{"name":"Ana","answers":[{"n":1,"answer":"B","unclear":false},{"n":2,"answer":"Good","score":4,"reason":"Clear"}]}\n```');
    const draft = makeReview(ex, parsed, { id: 'q1', url: 'blob:1' });
    expect(draft.name).toBe('Ana');
    expect(draft.rows[0].earned).toBe(1);
    expect(draft.rows[1].earned).toBe(4);
    expect(draft.rows[1].flag).toBe('ai');
  });

  it('generates escaped printable A4 sheetHTML and CSV/TSV exports', () => {
    const { exam, results } = createSampleExam();
    expect(exam.items).toHaveLength(20);
    expect(examMax(exam)).toBe(26); // 10 MC + 5 TF + 3 ID + 3 enum + 5 essay
    expect(results).toHaveLength(14);

    const html = sheetHTML({ ...exam, title: 'Quiz <1>' });
    expect(html).toContain('<title>Answer sheet - Quiz &lt;1&gt;</title>');
    expect(html).toContain('20 items');
    expect(html).toContain('<em>/ 26</em>');
    // 4 corner squares plus the "on" cells of the code strip, and one circle per option.
    const lay = layoutSheet(exam);
    const onCells = lay.pages[0].strip.filter(Boolean).length;
    expect(html.match(/class="sq"/g)).toHaveLength(4 + onCells);
    expect(html.match(/class="bb"/g)).toHaveLength(lay.pages[0].bubbles.length);

    const csv = resultsCSV(exam, results);
    expect(csv.split('\r\n')).toHaveLength(15);
    const tsv = resultsTSV(exam, results);
    expect(tsv.split('\n')).toHaveLength(15);
  });

  it('generates printable A4 questionnaireHTML with choices, escaped text, and zero leaked keys', () => {
    const ex = makeExam([
      {
        ...blankItem('mc'),
        key: 'B',
        q: 'Which organelle is the powerhouse of the cell?',
        choices: ['Nucleus', 'Mitochondria', 'Ribosome', 'Vacuole'],
      },
      {
        ...blankItem('tf'),
        key: 'T',
        q: 'Plants produce oxygen during daylight.',
      },
      {
        ...blankItem('id'),
        key: 'chloroplast_secret',
        q: 'Name the green structure in plant leaves.',
      },
      {
        ...blankItem('enum'),
        key: 'secret_petal\nsecret_sepal',
        need: 2,
        q: 'List two flower parts.',
      },
      {
        ...blankItem('essay'),
        pts: 5,
        q: 'Explain <why> sunlight matters.',
        rubric: 'secret_rubric_text',
      },
    ]);

    const html = questionnaireHTML(ex, {
      school: 'Sampaguita <Elem>',
      teacher: "Ma'am Reyes",
    });

    expect(html).toContain('Sampaguita &lt;Elem&gt;');
    expect(html).toContain("Ma&#39;am Reyes");
    expect(html).toContain('Which organelle is the powerhouse of the cell?');
    expect(html).toContain('<b>B.</b> <span>Mitochondria</span>');
    expect(html).toContain('Plants produce oxygen during daylight.');
    expect(html).toContain('Name the green structure in plant leaves.');
    expect(html).toContain('List two flower parts.');
    expect(html).toContain('Explain &lt;why&gt; sunlight matters.');
    expect(html).toContain('Code EX1');

    // Never leak answer keys or grading rubrics in student questionnaires
    expect(html).not.toContain('chloroplast_secret');
    expect(html).not.toContain('secret_petal');
    expect(html).not.toContain('secret_rubric_text');
  });
});

describe('reviews from scanned Tsek sheets', () => {
  const ex = makeExam([
    { ...blankItem('mc'), key: 'B' },
    { ...blankItem('mc'), key: 'C' },
    { ...blankItem('tf'), key: 'T' },
    { ...blankItem('id'), key: 'xylem' },
  ]);

  it('marks bubbles, keeps flags, and leaves written answers for the teacher', () => {
    const r = reviewFromScan(ex, {
      page: 0,
      pageCount: 1,
      items: [0, 1, 2, 3],
      answers: [
        { item: 0, ans: 'B', flag: '' },
        { item: 1, ans: 'A,C', flag: 'multi' },
        { item: 2, ans: 'T', flag: 'unclear' },
      ],
      crops: { name: 'data:name', items: { 3: 'data:id' } },
    });
    expect(r.source).toBe('sheet');
    expect(r.rows.map((x) => [x.ans, x.earned, x.flag])).toEqual([
      ['B', 1, ''],
      ['A,C', 0, 'multi'],
      ['T', 1, 'unclear'],
      ['', 0, ''],
    ]);
    expect(r.crops?.items[3]).toBe('data:id');
  });

  it('adds page 2 to the same paper, and only once', () => {
    const p1 = reviewFromScan(ex, {
      page: 0,
      pageCount: 2,
      items: [0, 1],
      answers: [
        { item: 0, ans: 'B', flag: '' },
        { item: 1, ans: 'C', flag: '' },
      ],
    });
    const page2 = {
      page: 1,
      pageCount: 2,
      items: [2, 3],
      answers: [{ item: 2, ans: 'F', flag: '' as const }],
      crops: { items: { 3: 'data:id' } },
    };
    expect(wantsPage(p1, ex.id, page2)).toBe(true);
    const both = mergeScanPage(ex, { ...p1, name: 'Ana' }, page2);
    expect(both.name).toBe('Ana');
    expect(both.pages).toEqual([0, 1]);
    expect(both.rows.map((x) => x.ans)).toEqual(['B', 'C', 'F', '']);
    expect(both.crops?.items[3]).toBe('data:id');
    expect(wantsPage(both, ex.id, page2)).toBe(false);
    expect(wantsPage({ ...p1, rid: 'saved' }, ex.id, page2)).toBe(false);
  });
});
