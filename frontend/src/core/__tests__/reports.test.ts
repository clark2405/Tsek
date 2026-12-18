import { describe, expect, it } from 'vitest';
import { classRecord, WEIGHT_PRESETS } from '../deped';
import {
  classRecordTable,
  leastMasteredTable,
  mpsTable,
  reportHTML,
  tableTSV,
  tosTable,
} from '../reports';
import { createSampleExam } from '../sample';

describe('report tables', () => {
  const { exam, results } = createSampleExam();

  it('has a row per section in the MPS table and matches the head', () => {
    const t = mpsTable(exam, results);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]![0]).toBe('6 - Sampaguita');
    expect(t.rows[0]).toHaveLength(t.head.length);
    expect(t.rows[0]![1]).toBe(results.length);
  });

  it('lists every competency once in the weakest-first table', () => {
    const t = leastMasteredTable(exam, results);
    expect(t.rows.map((r) => r[0]).sort()).toEqual([
      'Describe how plants make food',
      'Describe the parts of a flower and how plants reproduce',
      'Describe the parts of a plant and what they do',
    ]);
    const pcts = t.rows.map((r) => Number(r[2]));
    expect([...pcts].sort((a, b) => a - b)).toEqual(pcts);
  });

  it('counts every item once in the table of specifications', () => {
    const t = tosTable(exam);
    expect(t.foot?.[0]).toBe('Total');
    const countCol = t.head.indexOf('Items');
    expect(t.foot?.[countCol]).toBe(exam.items.length);
    expect(t.rows.reduce((s, r) => s + Number(r[countCol]), 0)).toBe(exam.items.length);
    // No "No level" column when every item has a level.
    expect(t.head).not.toContain('No level');
  });

  it('builds a class record with the highest possible scores first', () => {
    const rec = classRecord([exam], results, WEIGHT_PRESETS[1]!.weights);
    const t = classRecordTable(rec);
    expect(t.rows[0]![0]).toBe('Highest possible score');
    expect(t.rows).toHaveLength(results.length + 1);
    for (const r of t.rows) expect(r).toHaveLength(t.head.length);
    // Only Written Work has an exam, so there is no grade yet.
    expect(t.note).toMatch(/Performance Tasks and Quarterly Assessment/);
  });

  it('copies as tab-separated text and prints escaped HTML', () => {
    const t = { title: 'T', head: ['a', 'b'], rows: [['<x>', 1]], foot: ['Total', 1] };
    expect(tableTSV(t)).toBe('a\tb\n<x>\t1\nTotal\t1');
    const html = reportHTML('Report <1>', ['Sec & 1'], [t]);
    expect(html).toContain('Report &lt;1&gt;');
    expect(html).toContain('Sec &amp; 1');
    expect(html).toContain('<td>&lt;x&gt;</td>');
    expect(html).not.toContain('<x>');
  });
});
