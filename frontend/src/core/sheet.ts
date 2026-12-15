import { enumKeys, examMax, itemMax, LET } from './scoring';
import {
  FOOTER_Y,
  FRAME,
  layoutSheet,
  MARKER,
  MARKER_CENTRES,
  MAX_PAGES,
  STRIP,
  stripCellCentre,
  type LayoutPage,
  type MmRect,
} from './sheetLayout';
import { fmt } from './stats';
import type { Exam } from './types';

export function escHtml(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

const mm = (v: number) => `${Math.round(v * 100) / 100}mm`;
const at = (r: MmRect) => `left:${mm(r.x)};top:${mm(r.y)};width:${mm(r.w)};height:${mm(r.h)}`;

function sheetPageHTML(ex: Exam, page: LayoutPage, pageCount: number, max: number): string {
  const parts: string[] = [];
  // Corner squares and code cells are drawn as borders, which print even when the
  // browser's "background graphics" option is off.
  for (const c of MARKER_CENTRES) {
    parts.push(
      `<i class="sq" style="left:${mm(c.x - MARKER / 2)};top:${mm(c.y - MARKER / 2)};border-width:${mm(MARKER / 2)}"></i>`
    );
  }
  page.strip.forEach((on, i) => {
    if (!on) return;
    const c = stripCellCentre(i);
    parts.push(
      `<i class="sq" style="left:${mm(c.x - STRIP.cell / 2)};top:${mm(c.y - STRIP.cell / 2)};border-width:${mm(STRIP.cell / 2)}"></i>`
    );
  });

  const sub = [ex.subject, ex.section].filter(Boolean).join(' · ');
  const pageNote = pageCount > 1 ? `Page ${page.index + 1} of ${pageCount}` : '';
  parts.push(
    `<div class="tt" style="left:${mm(MARKER + 4)};top:0;width:${mm(FRAME.w - 2 * MARKER - 8)}">${escHtml(ex.title || 'Answer sheet')}</div>`,
    `<div class="st" style="left:${mm(MARKER + 4)};top:${mm(9.5)};width:${mm(FRAME.w - 2 * MARKER - 8)}">${escHtml([sub, pageNote].filter(Boolean).join(' · '))}</div>`
  );

  for (const f of page.fields) {
    if (f.kind === 'item') {
      const essay = page.essays.some((e) => e.item === f.item);
      parts.push(
        `<div class="${essay ? 'eb' : 'ln'}" style="${at(f.rect)}"></div>` +
          (f.label
            ? `<span class="sl" style="left:${mm(f.rect.x - 5)};top:${mm(f.rect.y + f.rect.h - 4.5)}">${f.label}</span>`
            : '')
      );
    } else {
      const extra = f.kind === 'score' ? `<em>/ ${fmt(max)}</em>` : '';
      parts.push(`<div class="fd" style="${at(f.rect)}"><span>${f.label}</span>${extra}</div>`);
    }
  }

  parts.push(
    `<div class="dr" style="left:0;top:${mm(41)};width:${mm(FRAME.w)}"><b>Directions:</b> Shade one circle fully for each answer, with a pencil or a dark pen. Write clearly on the lines. Erase changes cleanly. Don’t write on the black squares or the strip at the bottom.</div>`
  );

  for (const l of page.labels) {
    parts.push(`<b class="nm" style="left:${mm(l.x - 9)};top:${mm(l.y - 2.4)}">${l.text}</b>`);
  }
  for (const b of page.bubbles) {
    parts.push(
      `<span class="bb" style="left:${mm(b.cx - b.r)};top:${mm(b.cy - b.r)};width:${mm(b.r * 2)};height:${mm(b.r * 2)}">${b.letter}</span>`
    );
  }
  for (const e of page.essays) {
    const it = ex.items[e.item];
    parts.push(
      `<div class="eq" style="${at(e.textRect)}">${escHtml(it.q || 'Essay')} <i>(${fmt(itemMax(it))} pts)</i></div>`
    );
  }

  parts.push(
    `<div class="ft" style="left:${mm(MARKER + 4)};top:${mm(FOOTER_Y)};width:${mm(FRAME.w - 2 * MARKER - 8)}"><span>${ex.items.length} items</span><span>Tsek · Code ${escHtml(ex.id.slice(-6).toUpperCase())}</span></div>`
  );
  return `<section class="pg">${parts.join('')}</section>`;
}

export function sheetHTML(ex: Exam): string {
  const layout = layoutSheet(ex);
  const max = examMax(ex);
  const pages = layout.pages
    .map((p) => sheetPageHTML(ex, p, layout.pages.length, max))
    .join('');
  const warn = layout.overflow
    ? `<p class="warn">This exam needs ${layout.pages.length} pages. Tsek can read up to ${MAX_PAGES}, so split it into two exams.</p>`
    : '';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Answer sheet - ${escHtml(ex.title)}</title><style>
@page{margin:12mm}*{box-sizing:border-box}
html,body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:10pt/1.3 Arial,sans-serif;color:#000}
.bar{max-width:${FRAME.w}mm;margin:6mm auto;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:10pt}
.bar button{font-size:13pt;font-weight:700;padding:7px 16px;cursor:pointer}
.warn{max-width:${FRAME.w}mm;margin:0 auto 4mm;color:#b00;font-weight:700}
.pg{position:relative;width:${FRAME.w}mm;height:${FRAME.h}mm;margin:0 auto 10mm;break-after:page;overflow:hidden}
.pg:last-child{break-after:auto}
.pg>*{position:absolute}
.sq{width:0;height:0;border-style:solid;border-color:#000}
.tt{font-size:15pt;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st{font-size:9.5pt;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fd{border:1px solid #000;padding:.8mm 1.5mm;font-size:8pt;color:#333}
.fd em{position:absolute;right:3mm;bottom:2mm;font-style:normal;font-size:13pt;color:#000}
.dr{font-size:8.5pt;line-height:1.35}
.nm{width:9mm;text-align:right;font-size:9pt;line-height:4.8mm}
.bb{border:.3mm solid #000;border-radius:50%;display:grid;place-items:center;font-size:6pt;color:#a0a0a0;line-height:1}
.ln{border-bottom:.3mm solid #000}
.sl{font-size:9pt}
.eb{border:.3mm solid #000}
.eq{font-size:9pt;overflow:hidden}.eq i{color:#555}
.ft{display:flex;justify-content:space-between;font-size:8pt;color:#555}
@media screen{body{background:#eee}.pg{background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.2);outline:12mm solid #fff}}
@media print{.bar,.warn{display:none}.pg{margin:0}}
</style></head><body>
<div class="bar"><button onclick="print()">Print this sheet</button><span>Print at 100% (actual size) on A4 or short bond. One sheet per student.</span></div>
${warn}${pages}</body></html>`;
}

export function questionnaireHTML(
  ex: Exam,
  meta?: { school?: string; teacher?: string }
): string {
  const subtitle = [ex.subject, ex.section, meta?.teacher].filter(Boolean).join(' · ');
  const blocksHtml = ex.items
    .map((it, i) => {
      const n = i + 1;
      const pts = Number(it.pts) || 1;
      const maxPts = it.type === 'enum' ? (Number(it.need) || enumKeys(it).length || 1) * pts : pts;

      if (it.type === 'mc') {
        const count = Number(it.opts) || 4;
        const choicesHtml = LET.slice(0, count)
          .split('')
          .map((l, idx) => {
            const text = it.choices?.[idx]?.trim();
            return `<div class="ch"><b>${l}.</b> <span>${text ? escHtml(text) : '____________________'}</span></div>`;
          })
          .join('');
        return `<div class="qitem">
  <div class="qstem"><b>${n}.</b> <span>${it.q?.trim() ? escHtml(it.q) : `Question ${n}`}</span></div>
  <div class="choices">${choicesHtml}</div>
</div>`;
      }

      if (it.type === 'tf') {
        return `<div class="qitem">
  <div class="qstem"><b>${n}.</b> <span class="blank">________</span> <span>${it.q?.trim() ? escHtml(it.q) : `True or False statement ${n}`}</span></div>
</div>`;
      }

      if (it.type === 'id') {
        return `<div class="qitem">
  <div class="qstem"><b>${n}.</b> <span class="blank wide">__________________</span> <span>${it.q?.trim() ? escHtml(it.q) : `Identification item ${n}`}</span></div>
</div>`;
      }

      if (it.type === 'enum') {
        const k = Number(it.need) || enumKeys(it).length || 3;
        const linesHtml = Array.from(
          { length: k },
          (_, j) => `<div class="eline"><span>${String.fromCharCode(97 + j)}.</span><span class="ln"></span></div>`
        ).join('');
        return `<div class="qitem">
  <div class="qstem"><b>${n}.</b> <span>${it.q?.trim() ? escHtml(it.q) : `Give ${k} answers.`} <i>(${fmt(maxPts)} pts)</i></span></div>
  <div class="elines">${linesHtml}</div>
</div>`;
      }

      return `<div class="qitem">
  <div class="qstem"><b>${n}.</b> <span>${it.q?.trim() ? escHtml(it.q) : `Essay question ${n}`} <i>(${fmt(maxPts)} pts)</i></span></div>
  <div class="ebox"></div>
</div>`;
    })
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Questionnaire - ${escHtml(ex.title || 'Exam')}</title><style>
@page{size:A4;margin:14mm}
body{font:11pt/1.45 Arial,sans-serif;color:#000;margin:0 auto;max-width:190mm}
.bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:6mm;padding:3mm 4mm;border:1px solid #ccc;border-radius:4px;background:#f8f6f2}
.bar button{font-size:12pt;font-weight:700;padding:6px 14px;cursor:pointer}
.bar label{font-size:10pt;display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.school{font-size:10pt;font-weight:700;text-transform:uppercase;letter-spacing:.6px;margin:0 0 1mm}
h1{font-size:16pt;margin:0 0 1.5mm}.sub{margin:0 0 4mm;font-size:10.5pt;color:#333}
.hd{display:grid;grid-template-columns:2fr 1fr;gap:3mm 6mm;border:1.5px solid #000;padding:3.5mm 4mm;margin-bottom:4mm}
.hd div{border-bottom:1px solid #000;padding-top:4mm;font-size:10pt}
.reusableNote{display:none;border:1.5px solid #000;padding:3mm 4mm;margin-bottom:4mm;font-size:10pt;font-weight:700}
body.reusable .hd{display:none}
body.reusable .reusableNote{display:block}
body.reusable .elines,body.reusable .ebox{display:none}
.dir{margin:0 0 5mm;font-size:10.5pt}
.qs{display:grid;gap:4mm}
body.twoCol .qs{grid-template-columns:1fr 1fr;column-gap:7mm;align-items:start}
.qitem{break-inside:avoid;display:grid;gap:1.8mm}
.qstem{display:flex;gap:2mm;align-items:baseline}.qstem b{min-width:6.5mm}
.blank{border-bottom:1px solid #000;display:inline-block;min-width:18mm;text-align:center;color:transparent}
.blank.wide{min-width:30mm}
.choices{display:grid;grid-template-columns:1fr 1fr;gap:1.5mm 4mm;padding-left:8.5mm}
.ch{display:flex;gap:1.5mm;align-items:baseline}
.elines{display:grid;grid-template-columns:1fr 1fr;gap:2mm 5mm;padding-left:8.5mm}
.eline{display:flex;align-items:flex-end;gap:2mm}.eline .ln{flex:1;border-bottom:1px solid #000;height:5mm}
.ebox{margin-left:8.5mm;border:1px solid #000;height:28mm}
.ft{margin-top:8mm;padding-top:2mm;border-top:1px solid #ccc;font-size:9pt;color:#555;display:flex;justify-content:space-between}
@media print{.bar{display:none}}
</style></head><body>
<div class="bar">
  <button onclick="print()">Print questionnaire</button>
  <label><input type="checkbox" onchange="document.body.classList.toggle('twoCol',this.checked)"> 2 columns (save paper)</label>
  <label><input type="checkbox" onchange="document.body.classList.toggle('reusable',this.checked)"> Reusable booklet (use separate Answer Sheet)</label>
</div>
${meta?.school ? `<div class="school">${escHtml(meta.school)}</div>` : ''}
<h1>${escHtml(ex.title || 'Questionnaire')}</h1>
${subtitle ? `<p class="sub">${escHtml(subtitle)}</p>` : ''}
<div class="hd"><div>Name:</div><div>Score: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; / ${fmt(examMax(ex))}</div><div>Grade and section:</div><div>Date:</div></div>
<div class="reusableNote">Do not write on this questionnaire. Shade or write your answers on the separate Answer Sheet.</div>
<p class="dir"><b>Directions:</b> Read each question carefully and choose or write the best answer. For True or False items, write <b>T</b> (Tama) or <b>F</b> (Mali).</p>
<div class="qs">${blocksHtml}</div>
<div class="ft"><span>${ex.items.length} items · ${fmt(examMax(ex))} pts</span><span>Code ${escHtml(ex.id.slice(-6).toUpperCase())}</span></div>
</body></html>`;
}
