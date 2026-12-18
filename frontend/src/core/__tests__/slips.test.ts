import { describe, expect, it } from 'vitest';
import { createSampleExam } from '../sample';
import { missedItems, rightAnswer, slipsHTML } from '../slips';
import { blankItem } from '../scoring';

describe('result slips', () => {
  const { exam, results } = createSampleExam();

  it('lists only items not fully right', () => {
    for (const r of results) {
      const miss = missedItems(exam, r);
      const full = exam.items.length - miss.length;
      expect(full).toBeGreaterThanOrEqual(0);
      for (const m of miss) expect(m.earned).toBeLessThan(m.max);
    }
  });

  it('shows the first accepted answer and readable true or false', () => {
    expect(rightAnswer({ ...blankItem('id'), key: 'stomata|stoma' })).toBe('stomata');
    expect(rightAnswer({ ...blankItem('tf'), key: 'F' })).toBe('False');
    expect(rightAnswer({ ...blankItem('enum'), key: 'petal|petals\nsepal' })).toBe('petal, sepal');
  });

  it('makes one slip per student, with or without the answers', () => {
    const withAns = slipsHTML(exam, results, { showAnswers: true });
    expect(withAns.match(/class="slip"/g)).toHaveLength(results.length);
    expect(withAns).toContain('the right answers');
    const without = slipsHTML(exam, results, { showAnswers: false });
    expect(without).not.toContain('photosynthesis');
    expect(without).toContain('Items to review');
  });

  it('escapes names', () => {
    const r = { ...results[0]!, name: '<b>Ana</b>' };
    expect(slipsHTML(exam, [r], { showAnswers: true })).toContain('&lt;b&gt;Ana&lt;/b&gt;');
  });
});
