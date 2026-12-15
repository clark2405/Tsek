import { enumKeys, examMax, LET } from './scoring';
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

export function sheetHTML(ex: Exam): string {
  const itemsHtml = ex.items
    .map((it, i) => {
      const n = i + 1;
      if (it.type === 'mc') {
        const bubbles = LET.slice(0, Number(it.opts) || 4)
          .split('')
          .map((l) => `<span class="b">${l}</span>`)
          .join('');
        return `<div class="it"><b>${n}.</b>${bubbles}</div>`;
      }
      if (it.type === 'tf') {
        return `<div class="it"><b>${n}.</b><span class="b">T</span><span class="b">F</span></div>`;
      }
      if (it.type === 'id') {
        return `<div class="it h"><b>${n}.</b><span class="ln"></span></div>`;
      }
      if (it.type === 'enum') {
        const k = Number(it.need) || enumKeys(it).length || 3;
        const lines = Array.from(
          { length: k },
          (_, j) => `<span>${String.fromCharCode(97 + j)}.</span><span class="ln"></span>`
        ).join('');
        return `<div class="it w"><b>${n}.</b><div class="en">${lines}</div></div>`;
      }
      return `<div class="it w es"><b>${n}.</b><div style="flex:1"><div class="q">${escHtml(it.q)} <i>(${fmt(it.pts)} pts)</i></div><div class="box"></div></div></div>`;
    })
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Answer sheet - ${escHtml(ex.title)}</title><style>
@page{size:A4;margin:14mm}body{font:12pt/1.4 Arial,sans-serif;color:#000;margin:0 auto;max-width:190mm}h1{font-size:16pt;margin:0 0 2mm}p{margin:0 0 4mm}
.hd{display:grid;grid-template-columns:2fr 1fr;gap:3mm 6mm;border:1.5px solid #000;padding:4mm;margin-bottom:5mm}.hd div{border-bottom:1px solid #000;padding-top:5mm;font-size:10pt}
.g{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm 3mm}.it{display:flex;align-items:center;gap:1.6mm;break-inside:avoid}.it b{min-width:8mm;text-align:right}
.b{width:7mm;height:7mm;border:1.2px solid #000;border-radius:50%;display:inline-grid;place-items:center;font-size:8pt;color:#888}
.h{grid-column:span 2}.w{grid-column:1/-1;align-items:flex-start}.ln{flex:1;border-bottom:1px solid #000;height:7mm}.en{flex:1;display:grid;grid-template-columns:6mm 1fr;gap:2mm}
.q{margin-bottom:2mm}.box{border:1px solid #000;height:45mm}.ft{margin-top:6mm;font-size:9pt;color:#555;display:flex;justify-content:space-between}
button{font-size:14pt;padding:8px 18px;margin-bottom:6mm}@media print{button{display:none}}</style></head><body>
<button onclick="print()">Print this sheet</button>
<h1>${escHtml(ex.title || 'Answer sheet')}</h1><p>${escHtml([ex.subject, ex.section].filter(Boolean).join(' · '))}</p>
<div class="hd"><div>Name:</div><div>Score: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; / ${fmt(examMax(ex))}</div><div>Grade and section:</div><div>Date:</div></div>
<p><b>Directions:</b> Shade the circle of your answer completely. Write clearly on the lines. If you change an answer, erase it cleanly or cross it out.</p>
<div class="g">${itemsHtml}</div><div class="ft"><span>${ex.items.length} items</span><span>Code ${escHtml(ex.id.slice(-6).toUpperCase())}</span></div></body></html>`;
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
