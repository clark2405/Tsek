/**
 * The DepEd reports as plain tables. One table feeds the screen, the
 * copy-for-Excel text and the printed page, so the three always agree.
 */
import {
  COMPONENT_LABEL,
  itemAnalysis,
  itemRanges,
  LEVELS,
  mpsReport,
  tableOfSpecs,
  toTSV,
  type ClassRecord,
} from './deped';
import { escHtml } from './sheet';
import { fmt } from './stats';
import type { Exam, ExamResult } from './types';

export type Cell = string | number | null;

export interface ReportTable {
  title: string;
  head: string[];
  rows: Cell[][];
  /** A last row set in bold, such as a total. */
  foot?: Cell[];
  /** Columns to align right (numbers). */
  numeric?: number[];
  note?: string;
}

const pct = (v: number | null) => (v == null ? null : v.toFixed(2));

export function mpsTable(exam: Exam, results: ExamResult[]): ReportTable {
  const { rows, all } = mpsReport(exam, results);
  const line = (r: NonNullable<typeof all>): Cell[] => [
    r.section,
    r.n,
    fmt(r.hps),
    fmt(r.totalScore),
    r.mean.toFixed(2),
    pct(r.mps),
    r.level,
    fmt(r.highest),
    fmt(r.lowest),
    r.passed,
  ];
  return {
    title: 'Mean Percentage Score',
    head: [
      'Section',
      'Papers',
      'Highest possible',
      'Total score',
      'Mean',
      'MPS (%)',
      'Mastery',
      'Highest',
      'Lowest',
      'At 75% or more',
    ],
    rows: rows.map(line),
    foot: rows.length > 1 && all ? line(all) : undefined,
    numeric: [1, 2, 3, 4, 5, 7, 8, 9],
    note: 'MPS is the mean score over the highest possible score, times 100.',
  };
}

export function leastMasteredTable(exam: Exam, results: ExamResult[]): ReportTable {
  const { competencies } = itemAnalysis(exam, results);
  return {
    title: 'Competencies, weakest first',
    head: ['Learning competency', 'Items', '% of points earned', 'Mastery', 'Least mastered'],
    rows: competencies.map((c) => [
      c.competency,
      itemRanges(c.items),
      pct(c.percent),
      c.level,
      c.leastMastered ? 'Yes' : '',
    ]),
    numeric: [2],
    note: 'Least mastered: the class earned less than 75% of the points on its items.',
  };
}

export function itemTable(exam: Exam, results: ExamResult[]): ReportTable {
  const { items } = itemAnalysis(exam, results);
  const n = results.filter((r) => r.examId === exam.id).length;
  return {
    title: 'Item analysis',
    head: [
      'Item',
      'Learning competency',
      `Got it right (of ${n})`,
      '% of points earned',
      'Mastery',
    ],
    rows: items.map((r) => [r.n, r.competency, r.correct, pct(r.percent), r.level]),
    numeric: [0, 2, 3],
  };
}

export function tosTable(exam: Exam): ReportTable {
  const { rows, total } = tableOfSpecs(exam);
  const anyUntagged = rows.some((r) => r.byLevel.none.length);
  const levels = [...LEVELS, ...(anyUntagged ? [{ id: 'none' as const, label: 'No level' }] : [])];
  const line = (r: (typeof rows)[number]): Cell[] => [
    r.competency,
    ...levels.map((l) => (r.byLevel[l.id].length ? itemRanges(r.byLevel[l.id]) : '')),
    r.count,
    pct(r.percent),
    fmt(r.points),
  ];
  return {
    title: 'Table of specifications',
    head: ['Learning competency', ...levels.map((l) => l.label), 'Items', '% of items', 'Points'],
    rows: rows.map(line),
    foot: rows.length
      ? [
          'Total',
          ...levels.map((l) => total.byLevel[l.id].length || ''),
          total.count,
          pct(total.percent),
          fmt(total.points),
        ]
      : undefined,
    numeric: [levels.length + 1, levels.length + 2, levels.length + 3],
    note: 'Level columns list the item numbers; the total row counts them.',
  };
}

export function classRecordTable(rec: ClassRecord): ReportTable {
  const head: string[] = ['Learner'];
  const numeric: number[] = [];
  const hpsRow: Cell[] = ['Highest possible score'];
  for (const c of rec.components) {
    const label = COMPONENT_LABEL[c.component];
    c.columns.forEach((col, i) => {
      head.push(`${label} ${i + 1}: ${col.title}`);
      hpsRow.push(fmt(col.hps));
    });
    head.push(`${label} total`, `${label} PS`, `${label} WS (${c.weight}%)`);
    hpsRow.push(fmt(c.hps), '100.00', c.weight.toFixed(2));
  }
  head.push('Initial grade', 'Quarterly grade');
  hpsRow.push('100.00', '100');
  for (let i = 1; i < head.length; i++) numeric.push(i);

  const rows: Cell[][] = [hpsRow];
  for (const s of rec.students) {
    const row: Cell[] = [s.name];
    for (const c of rec.components) {
      const p = s.parts[c.component];
      for (const v of p.scores) row.push(v == null ? '' : fmt(v));
      row.push(fmt(p.total), pct(p.ps), pct(p.ws));
    }
    row.push(pct(s.initialGrade), s.quarterlyGrade);
    rows.push(row);
  }
  const missing = rec.missingComponents.map((c) => COMPONENT_LABEL[c]).join(' and ');
  return {
    title: 'Class record',
    head,
    rows,
    numeric,
    note: missing
      ? `No grade yet: add an exam that counts as ${missing}.`
      : 'A blank score is a missing paper and counts as zero. Grades follow DepEd Order No. 8, s. 2015.',
  };
}

export function tableTSV(t: ReportTable): string {
  return toTSV([t.head, ...t.rows, ...(t.foot ? [t.foot] : [])]);
}

/** A page to print or save: a heading, the details, then each table. */
export function reportHTML(
  title: string,
  details: string[],
  tables: ReportTable[],
  opts: { landscape?: boolean } = {}
): string {
  const tableHtml = (t: ReportTable) => {
    const num = new Set(t.numeric ?? []);
    const td = (c: Cell, i: number, tag: 'td' | 'th' = 'td') =>
      `<${tag}${num.has(i) ? ' class="n"' : ''}>${escHtml(c ?? '')}</${tag}>`;
    return `<section>
<h2>${escHtml(t.title)}</h2>
<table>
<thead><tr>${t.head.map((h, i) => td(h, i, 'th')).join('')}</tr></thead>
<tbody>
${t.rows.map((r) => `<tr>${r.map((c, i) => td(c, i)).join('')}</tr>`).join('\n')}
${t.foot ? `<tr class="foot">${t.foot.map((c, i) => td(c, i)).join('')}</tr>` : ''}
</tbody>
</table>
${t.note ? `<p class="note">${escHtml(t.note)}</p>` : ''}
</section>`;
  };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<style>
@page { size: A4 ${opts.landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
* { box-sizing: border-box; }
body { font: 11pt/1.35 Arial, Helvetica, sans-serif; color: #111; margin: 0; padding: 16px; }
h1 { font-size: 16pt; margin: 0 0 4px; }
.meta { margin: 0 0 14px; color: #333; }
h2 { font-size: 12pt; margin: 18px 0 6px; }
table { border-collapse: collapse; width: 100%; font-size: 9.5pt; }
th, td { border: 1px solid #555; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #eee; font-weight: 700; }
.n { text-align: right; font-variant-numeric: tabular-nums; }
.foot td { font-weight: 700; background: #f6f6f6; }
.note { font-size: 9pt; color: #444; margin: 6px 0 0; }
section { break-inside: avoid; }
@media print { body { padding: 0; } }
</style></head>
<body>
<h1>${escHtml(title)}</h1>
<p class="meta">${details.filter(Boolean).map(escHtml).join(' · ')}</p>
${tables.map(tableHtml).join('\n')}
</body></html>`;
}
