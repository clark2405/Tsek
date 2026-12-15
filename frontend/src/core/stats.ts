import { examMax, itemMax, LET, tfv } from './scoring';
import type { Exam, ExamItem, ExamResult, ExamSummary, ItemStat, Tone } from './types';

export const MASTERY: ReadonlyArray<readonly [number, string]> = [
  [96, 'Mastered'],
  [86, 'Closely approximating mastery'],
  [66, 'Moving towards mastery'],
  [35, 'Average mastery'],
  [15, 'Low mastery'],
  [5, 'Very low mastery'],
  [0, 'Absolutely no mastery'],
];

export function summary(ex: Exam, allResults: ExamResult[]): ExamSummary | null {
  const rs = allResults.filter((r) => r.examId === ex.id);
  if (!rs.length) return null;
  const mx = examMax(ex);
  const scores = rs.map((r) => r.total);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const sd = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length);
  const mps = mx ? (mean / mx) * 100 : 0;
  const lvl = (MASTERY.find(([t]) => mps >= t) ?? MASTERY[MASTERY.length - 1])[1];
  const pass = mx ? scores.filter((v) => v / mx >= 0.75).length : 0;
  return {
    n: scores.length,
    mean,
    sd,
    mps,
    hi: Math.max(...scores),
    lo: Math.min(...scores),
    mx,
    lvl,
    pass,
  };
}

/** Papers for one exam, best first, with the top and bottom 27% (at least 1 each). */
function groups(ex: Exam, allResults: ExamResult[]) {
  const rs = allResults
    .filter((r) => r.examId === ex.id)
    .slice()
    .sort((a, b) => b.total - a.total);
  const k = Math.max(1, Math.round(rs.length * 0.27));
  return { rs, up: rs.slice(0, k), lo: rs.slice(-k) };
}

export function itemStats(ex: Exam, allResults: ExamResult[]): ItemStat[] {
  const { rs, up, lo } = groups(ex, allResults);
  const frac = (r: ExamResult, i: number): number => {
    const m = itemMax(ex.items[i]);
    return m ? Math.min(1, (Number(r.rows[i]?.earned) || 0) / m) : 0;
  };
  const avg = (group: ExamResult[], i: number): number =>
    group.reduce((s, r) => s + frac(r, i), 0) / (group.length || 1);

  return ex.items.map((it, i) => {
    const p = avg(rs, i);
    const D = avg(up, i) - avg(lo, i);
    let opts: Record<string, number> | null = null;
    if (it.type === 'mc' || it.type === 'tf') {
      opts = {};
      for (const r of rs) {
        let a = String(r.rows[i]?.ans || '').trim().toUpperCase();
        if (it.type === 'tf') a = tfv(a);
        a = a || 'blank';
        opts[a] = (opts[a] || 0) + 1;
      }
    }
    return { i, it, p, D, opts };
  });
}

// ---- Distractors and key checks ------------------------------------------------

/** Below this many papers, the groups are too small for key checks or distractor tips. */
export const ANALYSIS_MIN = 10;

export type ChoiceTag = '' | 'pull' | 'upper' | 'dead';

export interface ChoiceStat {
  opt: string; // 'A'…, 'T'/'F', 'blank', or 'multi' (two or more marked)
  n: number;
  share: number;
  upShare: number;
  loShare: number;
  isKey: boolean;
  tag: ChoiceTag;
}

function choiceOf(it: ExamItem, raw: unknown): string {
  const a = String(raw ?? '').trim().toUpperCase();
  if (!a) return 'blank';
  if (it.type === 'tf') return tfv(a) || 'other';
  if (/[,\s]/.test(a) || a.length > 1) return 'multi';
  return a;
}

function optionsOf(it: ExamItem): string[] {
  return it.type === 'tf' ? ['T', 'F'] : LET.slice(0, Number(it.opts) || 4).split('');
}

/**
 * How often each choice was picked, overall and by the top and bottom groups.
 * Wrong choices get a tag once there are enough papers:
 * - 'upper': top scorers picked it more than low scorers, so it may be confusing
 * - 'pull': a quarter or more of the class picked it, a shared misconception
 * - 'dead': under 5% picked it, so it isn't doing its job
 */
export function choiceStats(ex: Exam, allResults: ExamResult[], i: number): ChoiceStat[] | null {
  const it = ex.items[i];
  if (!it || (it.type !== 'mc' && it.type !== 'tf')) return null;
  const { rs, up, lo } = groups(ex, allResults);
  const key = it.type === 'tf' ? tfv(it.key) : String(it.key || '').trim().toUpperCase();
  const count = (group: ExamResult[], opt: string) =>
    group.filter((r) => choiceOf(it, r.rows[i]?.ans) === opt).length;
  const enough = rs.length >= ANALYSIS_MIN;

  const opts = [...optionsOf(it), 'multi', 'blank'];
  return opts
    .map((opt): ChoiceStat => {
      const n = count(rs, opt);
      const share = rs.length ? n / rs.length : 0;
      const upShare = up.length ? count(up, opt) / up.length : 0;
      const loShare = lo.length ? count(lo, opt) / lo.length : 0;
      const isKey = opt === key;
      let tag: ChoiceTag = '';
      const isOption = opt !== 'multi' && opt !== 'blank';
      if (enough && isOption && !isKey && it.type === 'mc') {
        if (upShare >= 0.2 && upShare > loShare) tag = 'upper';
        else if (share >= 0.25) tag = 'pull';
        else if (share < 0.05) tag = 'dead';
      }
      return { opt, n, share, upShare, loShare, isKey, tag };
    })
    .filter((c) => c.n > 0 || (c.opt !== 'multi' && c.opt !== 'blank'));
}

export interface KeyCheck {
  i: number;
  /** The answer most top scorers chose instead of the key, when there is one. */
  suggest: string | null;
  upShare: number; // share of the top group that chose `suggest`
  D: number;
}

/**
 * Items whose key may be wrong, once there are enough papers.
 *
 * Tsek suggests another answer when most of the top scorers and most of the
 * whole class chose it, and the top scorers did no better than the low scorers
 * on the keyed answer. Needing the whole class too keeps a hard item, where a
 * few strong students share a wrong answer by chance, from being flagged.
 *
 * Without a suggestion, it warns when low scorers clearly did better than high
 * scorers: at least 2 more of them got it right. With small groups, one
 * student's difference is noise.
 */
export function keyChecks(ex: Exam, allResults: ExamResult[]): KeyCheck[] {
  const { rs, up } = groups(ex, allResults);
  if (rs.length < ANALYSIS_MIN) return [];
  const stats = itemStats(ex, allResults);
  const warnD = Math.min(-0.15, -2 / up.length);
  const out: KeyCheck[] = [];
  ex.items.forEach((it, i) => {
    const D = stats[i].D;
    if (it.type === 'mc' || it.type === 'tf') {
      const key = it.type === 'tf' ? tfv(it.key) : String(it.key || '').trim().toUpperCase();
      const countIn = (group: ExamResult[], opt: string) =>
        group.filter((r) => choiceOf(it, r.rows[i]?.ans) === opt).length;
      const best = optionsOf(it)
        .map((opt) => ({ opt, c: countIn(up, opt) }))
        .sort((a, b) => b.c - a.c)[0];
      if (
        best &&
        best.opt !== key &&
        best.c / up.length >= 0.5 &&
        best.c > countIn(up, key) &&
        countIn(rs, best.opt) / rs.length >= 0.5 &&
        D <= 0.05
      ) {
        out.push({ i, suggest: best.opt, upShare: best.c / up.length, D });
        return;
      }
    }
    if (D <= warnD) out.push({ i, suggest: null, upShare: 0, D });
  });
  return out;
}

export function diffLabel(p: number): [string, Tone] {
  if (p > 0.8) return ['Very easy', ''];
  if (p > 0.6) return ['Easy', 'mint'];
  if (p > 0.4) return ['Average', 'mint'];
  if (p > 0.2) return ['Difficult', ''];
  return ['Very difficult', 'warn'];
}

export function discLabel(d: number): [string, Tone] {
  if (d >= 0.4) return ['Discriminates well', 'mint'];
  if (d >= 0.3) return ['Discriminates OK', 'mint'];
  if (d >= 0.2) return ['Revise', ''];
  return ['Poor · check it', 'warn'];
}

export function fmt(n: number | string): string {
  const num = Number(n);
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export function pct(a: number, b: number): string {
  return b ? `${Math.round((a / b) * 1000) / 10}%` : '';
}

export function mpsTone(p: number): Tone {
  if (p >= 75) return 'mint';
  if (p >= 50) return '';
  return 'warn';
}

export function fileName(ex: Pick<Exam, 'title'>): string {
  return (ex.title || 'exam').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'exam';
}

export function resultsTable(ex: Exam, allResults: ExamResult[]): string[][] {
  const rs = allResults
    .filter((r) => r.examId === ex.id)
    .slice()
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const mx = examMax(ex);
  return [
    ['Name', 'Section', 'Score', 'Total', 'Percent', ...ex.items.map((_, i) => `Item ${i + 1}`)],
    ...rs.map((r) => [
      r.name,
      r.section,
      fmt(r.total),
      fmt(mx),
      pct(r.total, mx),
      ...ex.items.map((_, i) => fmt(r.rows[i]?.earned || 0)),
    ]),
  ];
}

export function resultsCSV(ex: Exam, allResults: ExamResult[]): string {
  return resultsTable(ex, allResults)
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
}

export function resultsTSV(ex: Exam, allResults: ExamResult[]): string {
  return resultsTable(ex, allResults)
    .map((row) => row.join('\t'))
    .join('\n');
}
