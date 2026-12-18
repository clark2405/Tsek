import type {
  Exam,
  ExamItem,
  ExamResult,
  FlagType,
  ItemType,
  ResultRow,
  ReviewCrops,
  ReviewDraft,
  SheetReadOutput,
} from './types';

export const LET = 'ABCDEFGH';

export const TYPES: Record<ItemType, string> = {
  mc: 'Multiple choice',
  tf: 'True / False',
  id: 'Identification',
  enum: 'Enumeration',
  essay: 'Essay',
};

export const TSHORT: Record<ItemType, string> = {
  mc: 'Multiple choice',
  tf: 'True or false',
  id: 'Identification',
  enum: 'Enumeration',
  essay: 'Essay',
};

export const FLAG_LABELS: Record<Exclude<FlagType, ''>, string> = {
  unclear: 'Hard to read',
  near: 'Close: count it?',
  multi: 'Two answers marked',
  ai: 'Claude’s suggestion',
};

export function newId(prefix: string): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function blankItem(type: ItemType): ExamItem {
  return { type, key: '', pts: 1, opts: 4, need: '', q: '', rubric: '' };
}

export function parseKeyPaste(raw: string): ExamItem[] {
  const s = String(raw || '').toUpperCase().replace(/[^A-HTF]/g, '');
  if (!s) return [];
  const isTF = /^[TF]+$/.test(s);
  return s.split('').map((ch) => {
    const it = blankItem(isTF ? 'tf' : 'mc');
    it.key = ch;
    if (!isTF) {
      it.opts = Math.max(4, LET.indexOf(ch) + 1);
    }
    return it;
  });
}

export function norm(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tfv(s: unknown): 'T' | 'F' | '' {
  const v = norm(s);
  if (['t', 'true', 'tama', 'totoo'].includes(v)) return 'T';
  if (['f', 'false', 'mali'].includes(v)) return 'F';
  return '';
}

export function enumKeys(it: Pick<ExamItem, 'key'>): string[] {
  return String(it.key || '')
    .split(/\n|,|;/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function itemMax(it: Pick<ExamItem, 'type' | 'key' | 'pts' | 'need'>): number {
  const pts = Number(it.pts) || 1;
  if (it.type === 'enum') {
    return (Number(it.need) || enumKeys(it).length || 1) * pts;
  }
  return pts;
}

export function examMax(ex: Pick<Exam, 'items'>): number {
  return ex.items.reduce((sum, it) => sum + itemMax(it), 0);
}

export function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[n];
}

export function close(key: string, ans: string): boolean {
  return key.length >= 5 && lev(key, ans) <= (key.length >= 9 ? 2 : 1);
}

/** No spaces, so "mag-aaral" is "magaaral" and "carbon dioxide" is "carbondioxide". */
export function squash(s: unknown): string {
  return norm(s).replace(/ /g, '');
}

/** The same answer, give or take spaces and hyphens. */
export function same(key: string, ans: string): boolean {
  return key === ans || key.replace(/ /g, '') === ans.replace(/ /g, '');
}

const CONS = 'bcdfghjklmnpqrstvwxyz';

/**
 * Folds the spellings Filipino words and loanwords swing between, so they
 * can be offered to the teacher as close: c/k, f/p, v/b, z/s, ch/ts, ll/ly,
 * kuwento/kwento, Diyos/Dios, o/u, e/i and doubled letters.
 */
export function variant(s: unknown): string {
  let v = squash(s)
    .replace(/ch/g, 'ts')
    .replace(/ll/g, 'ly')
    .replace(/qu/g, 'k')
    .replace(/[cq]/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/f/g, 'p')
    .replace(/v/g, 'b')
    .replace(/z/g, 's')
    .replace(/uw/g, 'w')
    .replace(/iy/g, 'y');
  let out = '';
  for (let i = 0; i < v.length; i++) {
    const c = v[i]!;
    const next = v[i + 1];
    if (CONS.includes(c) && (next === 'u' || next === 'i') && 'aeiou'.includes(v[i + 2] ?? '-')) {
      out += c + (next === 'u' ? 'w' : 'y');
      i++;
    } else {
      out += c;
    }
  }
  v = out.replace(/o/g, 'u').replace(/e/g, 'i');
  out = '';
  for (const c of v) if (c !== out[out.length - 1]) out += c;
  return out;
}

/** Close enough to ask the teacher about: a small typo or a spelling variant. */
export function nearly(key: string, ans: string): boolean {
  if (close(key, ans)) return true;
  const vk = variant(key);
  const va = variant(ans);
  return (vk.length >= 3 && vk === va) || close(vk, va);
}

/** Each enumeration key with its alternates: "petal|petals" accepts either. */
function enumAlts(it: Pick<ExamItem, 'key'>): string[][] {
  return enumKeys(it).map((k) => k.split('|').map(norm).filter(Boolean));
}

/**
 * Marks one answer. A close answer (see `nearly`) earns nothing and is
 * flagged 'near' for the teacher to count; with `acceptNear` it counts.
 */
export function auto(
  it: ExamItem,
  ans: unknown,
  lenient: boolean,
  prev?: Pick<ResultRow, 'ai'> | null,
  opts: { acceptNear?: boolean } = {}
): { earned: number; flag: FlagType } {
  const m = itemMax(it);
  if (it.type === 'essay') {
    const v = prev?.ai;
    return {
      earned: v == null ? 0 : Math.min(m, Math.max(0, Number(v) || 0)),
      flag: v == null ? '' : 'ai',
    };
  }
  if (it.type === 'enum') {
    const keys = enumAlts(it);
    const given = String(ans || '')
      .split(/\n|,|;/)
      .map(norm)
      .filter(Boolean);
    const used = new Set<number>();
    let hit = 0;
    let near = false;
    for (const g of given) {
      let j = keys.findIndex((alts, idx) => !used.has(idx) && alts.some((k) => same(k, g)));
      if (j < 0 && lenient) {
        const n = keys.findIndex((alts, idx) => !used.has(idx) && alts.some((k) => nearly(k, g)));
        if (n >= 0) {
          near = true;
          if (opts.acceptNear) j = n;
        }
      }
      if (j >= 0) {
        used.add(j);
        hit++;
      }
    }
    const need = Number(it.need) || keys.length;
    const pts = Number(it.pts) || 1;
    return {
      earned: Math.min(hit, need) * pts,
      flag: near ? 'near' : '',
    };
  }
  const a = norm(ans);
  if (!a) return { earned: 0, flag: '' };
  if (it.type === 'mc') {
    if (a.replace(/\s/g, '').length > 1) {
      return { earned: 0, flag: 'multi' };
    }
    return { earned: a === norm(it.key) ? m : 0, flag: '' };
  }
  if (it.type === 'tf') {
    const tAns = tfv(ans);
    return { earned: tAns && tAns === tfv(it.key) ? m : 0, flag: '' };
  }
  const alts = String(it.key || '')
    .split('|')
    .map(norm)
    .filter(Boolean);
  if (alts.some((k) => same(k, a))) return { earned: m, flag: '' };
  if (lenient && alts.some((k) => nearly(k, a))) {
    return { earned: opts.acceptNear ? m : 0, flag: 'near' };
  }
  return { earned: 0, flag: '' };
}

/**
 * The key with this student's close answers added as alternates, so the
 * same answer counts on every paper ("Accept for everyone").
 */
export function acceptIntoKey(it: ExamItem, ans: string): string {
  if (it.type === 'id') {
    const a = ans.trim();
    const alts = String(it.key || '').split('|').map(norm);
    return a && !alts.some((k) => same(k, norm(a))) ? `${it.key}|${a}` : it.key;
  }
  if (it.type !== 'enum') return it.key;
  const entries = enumKeys(it);
  const keys = enumAlts(it);
  const used = new Set<number>();
  const given = String(ans || '')
    .split(/\n|,|;/)
    .map((g) => g.trim())
    .filter(Boolean);
  const nearOnes: string[] = [];
  for (const g of given) {
    const j = keys.findIndex((alts, idx) => !used.has(idx) && alts.some((k) => same(k, norm(g))));
    if (j >= 0) used.add(j);
    else nearOnes.push(g);
  }
  for (const g of nearOnes) {
    const j = keys.findIndex((alts, idx) => !used.has(idx) && alts.some((k) => nearly(k, norm(g))));
    if (j < 0) continue;
    used.add(j);
    entries[j] = `${entries[j]}|${g}`;
  }
  return entries.join('\n');
}

export function rescoreResult(ex: Exam, result: ExamResult): ExamResult {
  const rows: ResultRow[] = ex.items.map((it, i) => {
    const o: ResultRow = result.rows[i] || { ans: '', earned: 0 };
    if (o.over) return o;
    const s = auto(it, o.ans, ex.lenient, o);
    return {
      ...o,
      earned: s.earned,
      flag: o.flag === 'unclear' ? 'unclear' : s.flag,
    };
  });
  const total = rows.reduce((sum, x) => sum + (Number(x.earned) || 0), 0);
  return {
    ...result,
    rows,
    total,
    max: examMax(ex),
  };
}

export function rescore(
  ex: Exam,
  allResults: ExamResult[]
): { results: ExamResult[]; updated: ExamResult[] } {
  const updated: ExamResult[] = [];
  const next = allResults.map((r) => {
    if (r.examId !== ex.id) return r;
    const rescored = rescoreResult(ex, r);
    updated.push(rescored);
    return rescored;
  });
  return { results: next, updated };
}

/**
 * Removes item `index` from the exam and the matching answer from every saved
 * paper of that exam, then re-marks those papers. Rows are matched to items by
 * position, so dropping the item without dropping its row would shift every
 * later answer onto the wrong item.
 */
export function removeItemAt(
  ex: Exam,
  allResults: ExamResult[],
  index: number
): { exam: Exam; results: ExamResult[] } {
  const exam: Exam = { ...ex, items: ex.items.filter((_, i) => i !== index) };
  const trimmed = allResults.map((r) =>
    r.examId === ex.id ? { ...r, rows: r.rows.filter((_, i) => i !== index) } : r
  );
  return { exam, results: rescore(exam, trimmed).results };
}

export function makeReview(
  ex: Exam,
  out: SheetReadOutput,
  q?: { id?: string; url?: string } | null
): ReviewDraft {
  const by: Record<number, NonNullable<SheetReadOutput['answers']>[number]> = {};
  for (const a of out?.answers || []) {
    by[Number(a.n)] = a;
  }
  const rows: ResultRow[] = ex.items.map((it, i) => {
    const o = by[i + 1] || {};
    let ans = o.answer ?? '';
    if (Array.isArray(ans)) ans = ans.join(', ');
    const ai =
      it.type === 'essay' && o.score != null && !Number.isNaN(Number(o.score))
        ? Number(o.score)
        : null;
    const r: ResultRow = {
      ans: String(ans),
      earned: 0,
      ai,
      reason: it.type === 'essay' ? String(o.reason || '') : '',
      over: false,
    };
    const s = auto(it, r.ans, ex.lenient, r);
    r.earned = s.earned;
    r.flag = o.unclear ? 'unclear' : s.flag;
    return r;
  });
  return {
    qid: q?.id,
    examId: ex.id,
    name: String(out?.name || ''),
    section: String(out?.section || ex.section || ''),
    url: q?.url || '',
    rows,
  };
}

/** One page of a Tsek sheet, read on the device (see omr.ts and lib/sheetScan.ts). */
export interface ScannedPage {
  page: number;
  pageCount: number;
  items: number[];
  answers: Array<{ item: number; ans: string; flag: '' | 'unclear' | 'multi' }>;
  crops?: ReviewCrops;
}

function scannedOutput(scan: ScannedPage): SheetReadOutput {
  return {
    answers: scan.answers.map((a) => ({
      n: a.item + 1,
      answer: a.ans,
      unclear: a.flag === 'unclear',
    })),
  };
}

export function reviewFromScan(
  ex: Exam,
  scan: ScannedPage,
  q?: { id?: string; url?: string } | null
): ReviewDraft {
  return {
    ...makeReview(ex, scannedOutput(scan), q),
    source: 'sheet',
    pages: [scan.page],
    pageCount: scan.pageCount,
    crops: { name: scan.crops?.name, items: { ...(scan.crops?.items || {}) } },
  };
}

/** Add another page of the same student's sheet to their open review. */
export function mergeScanPage(ex: Exam, review: ReviewDraft, scan: ScannedPage): ReviewDraft {
  const fresh = makeReview(ex, scannedOutput(scan), null);
  const onPage = new Set(scan.items);
  return {
    ...review,
    rows: review.rows.map((r, i) => (onPage.has(i) ? fresh.rows[i] : r)),
    pages: [...new Set([...(review.pages || []), scan.page])].sort((a, b) => a - b),
    crops: {
      name: review.crops?.name || scan.crops?.name,
      items: { ...(review.crops?.items || {}), ...(scan.crops?.items || {}) },
    },
  };
}

/** True when this review is a multi-page sheet still missing the scanned page. */
export function wantsPage(review: ReviewDraft, examId: string, scan: ScannedPage): boolean {
  return (
    review.examId === examId &&
    !review.rid &&
    review.source === 'sheet' &&
    (review.pageCount || 1) === scan.pageCount &&
    scan.pageCount > 1 &&
    !(review.pages || []).includes(scan.page)
  );
}

export function buildSheetPrompt(ex: Exam): string {
  const spec = ex.items
    .map((it, i) => {
      const n = i + 1;
      if (it.type === 'mc') {
        return `${n}: multiple choice, options ${LET.slice(0, Number(it.opts) || 4).split('').join('/')}`;
      }
      if (it.type === 'tf') return `${n}: true or false`;
      if (it.type === 'id') return `${n}: identification (a written word or short phrase)`;
      if (it.type === 'enum') {
        return `${n}: enumeration, up to ${Number(it.need) || enumKeys(it).length} short written answers (give an array of strings)`;
      }
      return `${n}: essay worth ${itemMax(it)} points. Question: ${it.q || '(not given)'}. Rubric: ${it.rubric || '(none; judge completeness and correctness)'}`;
    })
    .join('\n');

  return `You are helping a teacher check one student's paper answer sheet. Read the photo and transcribe what the STUDENT marked or wrote. Do not correct their answers or spelling.
Items on this test:
${spec}
Rules:
- Multiple choice: give the letter that is shaded, circled, or written. If two or more are marked, give them all like "A,C". If one was erased or crossed out, use the final answer.
- True or false: give "T" or "F" (Tama = T, Mali = F, a check mark = T, a cross = F).
- Blank item: answer "". If you can't read an item well, give your best guess and set "unclear": true.
- Essay: transcribe in at most 60 words, then give "score" (a number from 0 to the item's points) using the rubric and a one-sentence "reason".
- Also read the student's name and grade/section from the top of the sheet ("" if missing).
Reply with JSON only, no other text:
{"name":"","section":"","answers":[{"n":1,"answer":"B","unclear":false}]}`;
}

export function parseSheetJSON(t: string): SheetReadOutput {
  const s = String(t || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b < a) {
    throw new Error('Claude’s reply couldn’t be read');
  }
  return JSON.parse(s.slice(a, b + 1)) as SheetReadOutput;
}
