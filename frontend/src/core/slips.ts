/**
 * Result slips: one per student, six to an A4 page, with cut lines. Each
 * slip has the score, the items missed and, if the teacher wants, the right
 * answers, plus a line for a parent's signature.
 */
import { enumKeys, itemMax } from './scoring';
import { escHtml } from './sheet';
import { fmt } from './stats';
import type { Exam, ExamItem, ExamResult } from './types';

/** Missed items shown on one slip before "and N more". */
export const SLIP_MAX_MISSED = 24;

export interface SlipMiss {
  n: number;
  /** What the student wrote, or '' for blank. */
  ans: string;
  /** The right answer, as the slip shows it. */
  right: string;
  earned: number;
  max: number;
}

export function rightAnswer(it: ExamItem): string {
  if (it.type === 'tf') return it.key === 'T' ? 'True' : it.key === 'F' ? 'False' : '';
  if (it.type === 'id')
    return String(it.key || '')
      .split('|')[0]!
      .trim();
  if (it.type === 'enum') {
    return enumKeys(it)
      .map((k) => k.split('|')[0]!.trim())
      .join(', ');
  }
  if (it.type === 'essay') return '';
  return it.key;
}

export function missedItems(exam: Exam, r: ExamResult): SlipMiss[] {
  return exam.items.flatMap((it, i) => {
    const max = itemMax(it);
    const earned = Number(r.rows[i]?.earned) || 0;
    if (earned >= max) return [];
    return [
      { n: i + 1, ans: String(r.rows[i]?.ans ?? '').trim(), right: rightAnswer(it), earned, max },
    ];
  });
}

export function slipsHTML(
  exam: Exam,
  results: ExamResult[],
  opts: { showAnswers: boolean; school?: string; teacher?: string }
): string {
  const rs = results
    .filter((r) => r.examId === exam.id)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
  const sub = [exam.subject, opts.teacher, opts.school].filter(Boolean).map(escHtml).join(' · ');

  const slip = (r: ExamResult) => {
    const miss = missedItems(exam, r);
    const shown = miss.slice(0, SLIP_MAX_MISSED);
    const pct = r.max ? Math.round((r.total / r.max) * 100) : 0;
    const line = (m: SlipMiss) => {
      const part = m.earned > 0 ? ` <i>${fmt(m.earned)} of ${fmt(m.max)} pts</i>` : '';
      if (!opts.showAnswers || !m.right) return `<li><b>${m.n}</b>${part}</li>`;
      return `<li><b>${m.n}</b> ${escHtml(m.right)}${part}</li>`;
    };
    return `<div class="slip">
<div class="top"><span class="exam">${escHtml(exam.title || 'Exam')}</span><span class="sec">${escHtml(r.section || exam.section || '')}</span></div>
<div class="name">${escHtml(r.name || 'Unnamed student')}</div>
<div class="score"><b>${fmt(r.total)}</b> / ${fmt(r.max)} <span>${pct}%</span></div>
${
  miss.length
    ? `<div class="lbl">${opts.showAnswers ? 'To review · the right answers' : 'Items to review'}</div>
<ul class="${opts.showAnswers ? 'ans' : 'nums'}">${shown.map(line).join('')}</ul>${
        miss.length > shown.length
          ? `<div class="more">and ${miss.length - shown.length} more</div>`
          : ''
      }`
    : '<div class="lbl">Perfect score. Well done!</div>'
}
<div class="sign">Parent’s signature ____________________</div>
${sub ? `<div class="foot">${sub}</div>` : ''}
</div>`;
  };

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Result slips · ${escHtml(exam.title || 'Exam')}</title>
<style>
@page { size: A4 portrait; margin: 8mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt/1.3 Arial, Helvetica, sans-serif; color: #111; }
.sheet { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 92mm; width: 194mm; margin: 0 auto; }
.slip { border: 1px dashed #888; padding: 4mm 5mm; overflow: hidden; display: flex; flex-direction: column; gap: 1.2mm; break-inside: avoid; }
.top { display: flex; justify-content: space-between; gap: 4mm; font-size: 8.5pt; color: #333; }
.exam { font-weight: 700; }
.name { font-size: 13pt; font-weight: 700; }
.score { font-size: 11pt; }
.score b { font-size: 16pt; }
.score span { margin-left: 2mm; color: #333; }
.lbl { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.05em; color: #444; margin-top: 1mm; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6mm 3mm; }
ul.ans { grid-template-columns: 1fr 1fr; }
ul.nums { grid-template-columns: repeat(8, 1fr); }
li { overflow-wrap: anywhere; }
ul.nums li { white-space: nowrap; }
li b { display: inline-block; min-width: 5mm; }
li i { color: #555; font-style: normal; }
.more { font-size: 8pt; color: #444; }
.sign { margin-top: auto; font-size: 8.5pt; }
.foot { font-size: 7.5pt; color: #555; }
@media screen { body { background: #eee; padding: 12px; } .sheet { background: #fff; } }
</style></head>
<body>
<div class="sheet">
${rs.map(slip).join('\n')}
</div>
</body></html>`;
}
