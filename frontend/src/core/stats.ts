import { examMax, itemMax, tfv } from './scoring';
import type { Exam, ExamResult, ExamSummary, ItemStat, Tone } from './types';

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

export function itemStats(ex: Exam, allResults: ExamResult[]): ItemStat[] {
  const rs = allResults
    .filter((r) => r.examId === ex.id)
    .slice()
    .sort((a, b) => b.total - a.total);
  const n = rs.length;
  const k = Math.max(1, Math.round(n * 0.27));
  const up = rs.slice(0, k);
  const lo = rs.slice(-k);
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
