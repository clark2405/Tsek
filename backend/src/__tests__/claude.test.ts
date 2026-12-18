import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { askedItems, MODEL, readWithClaude, ReadError, tidyReading, toReadError, type Reading } from '../claude.ts';
import { itemLine, type Item } from '../items.ts';
import { rateLimiter } from '../limits.ts';
import { SYSTEM_PROMPT } from '../prompt.ts';

const it_ = (type: Item['type'], extra: Partial<Item> = {}): Item => ({ type, opts: 4, need: 2, pts: 1, q: '', rubric: '', ...extra });
const items: Item[] = [it_('mc'), it_('enum'), it_('essay', { pts: 5, q: 'Why?', rubric: 'Clear' })];
const a = (n: number, extra: Partial<Reading['answers'][number]> = {}) => ({
  n, answer: '', parts: [], confidence: 'high' as const, score: 0, reason: '', ...extra,
});

describe('tidyReading', () => {
  it('gives one answer per item in the shape the app takes', () => {
    const out = tidyReading(
      {
        name: ' Juan ',
        section: '7-A',
        answers: [a(1, { answer: ' B ' }), a(2, { parts: ['petal', ' ', 'sepal'] }), a(3, { answer: 'Because', score: 4, reason: 'Good.' })],
      },
      items,
      [1, 2, 3]
    );
    expect(out).toEqual({
      name: 'Juan',
      section: '7-A',
      answers: [
        { n: 1, answer: 'B', unclear: false },
        { n: 2, answer: ['petal', 'sepal'], unclear: false },
        { n: 3, answer: 'Because', unclear: false, score: 4, reason: 'Good.' },
      ],
      problems: { missing: [], repeated: [] },
    });
  });

  it('marks missing, repeated and unsure answers for the teacher', () => {
    const out = tidyReading(
      { name: '', section: '', answers: [a(1, { answer: 'A', confidence: 'low' }), a(1, { answer: 'C', confidence: 'medium' }), a(9)] },
      items,
      [1, 2, 3]
    );
    expect(out.problems).toEqual({ missing: [2, 3], repeated: [1] });
    expect(out.answers[0]).toEqual({ n: 1, answer: 'C', unclear: true });
    expect(out.answers[1]).toEqual({ n: 2, answer: [], unclear: true });
    expect(out.answers.map((x) => x.n)).toEqual([1, 2, 3]);
  });

  it('keeps essay scores within the item’s points', () => {
    const out = tidyReading({ name: '', section: '', answers: [a(3, { score: 9 })] }, items, [3]);
    expect(out.answers[0]?.score).toBe(5);
    const low = tidyReading({ name: '', section: '', answers: [a(3, { score: -2 })] }, items, [3]);
    expect(low.answers[0]?.score).toBe(0);
  });

  it('reads only the boxes asked for', () => {
    expect(askedItems({ mode: 'boxes', items, boxes: [{ n: 3, image: { mediaType: 'image/jpeg', data: 'x' } }] })).toEqual([3]);
  });
});

describe('itemLine', () => {
  it('uses the agents/sheet-reader.md wording', () => {
    expect(itemLine(it_('mc', { opts: 5 }), 1)).toBe('1: multiple choice, options A/B/C/D/E');
    expect(itemLine(it_('tf'), 2)).toBe('2: true or false');
    expect(itemLine(it_('id'), 3)).toBe('3: identification (a written word or short phrase)');
    expect(itemLine(it_('essay', { pts: 5 }), 4)).toBe('4: essay worth 5 points. Question: (not given). Rubric: (none; judge completeness and correctness)');
  });
});

describe('toReadError', () => {
  const headers = new Headers({ 'retry-after': '12' });
  it('treats rate limits, overload and lost connections as busy', () => {
    expect(toReadError(new Anthropic.RateLimitError(429, {}, 'slow', headers))).toMatchObject({ kind: 'busy', retryAfter: 12 });
    expect(toReadError(new Anthropic.InternalServerError(529, {}, 'overloaded', new Headers()))).toMatchObject({ kind: 'busy' });
    expect(toReadError(new Anthropic.APIConnectionError({ message: 'reset' }))).toMatchObject({ kind: 'busy' });
  });
  it('treats a rejected picture as unreadable and a bad key as setup', () => {
    expect(toReadError(new Anthropic.BadRequestError(400, {}, 'bad image', new Headers()))).toMatchObject({ kind: 'unreadable' });
    expect(toReadError(new Anthropic.AuthenticationError(401, {}, 'bad key', new Headers()))).toMatchObject({ kind: 'setup' });
  });
});

describe('readWithClaude', () => {
  function fakeClient(reply: object | Error) {
    const sent: any[] = [];
    const client = {
      beta: {
        messages: {
          parse: async (params: unknown) => {
            sent.push(params);
            if (reply instanceof Error) throw reply;
            return reply;
          },
        },
      },
    } as unknown as Anthropic;
    return { client, sent };
  }
  const req = { mode: 'photo' as const, items, pages: [{ mediaType: 'image/jpeg' as const, data: 'abc' }] };

  it('sends the picture, the items and the fixed rules', async () => {
    const { client, sent } = fakeClient({ stop_reason: 'end_turn', parsed_output: { name: '', section: '', answers: [a(1, { answer: 'D' })] } });
    const out = await readWithClaude(client, req);
    expect(out.answers[0]).toEqual({ n: 1, answer: 'D', unclear: false });
    const p = sent[0];
    expect(p.model).toBe(MODEL);
    expect(p.system).toBe(SYSTEM_PROMPT);
    expect(p.fallbacks).toBe('default');
    expect(p.output_config.format.type).toBe('json_schema');
    const blocks = p.messages[0].content;
    expect(blocks.some((b: any) => b.type === 'image' && b.source.data === 'abc')).toBe(true);
    expect(blocks.at(-1).text).toContain('3: essay worth 5 points. Question: Why?. Rubric: Clear');
  });

  it('turns a refusal or a cut-off reply into a plain error', async () => {
    await expect(readWithClaude(fakeClient({ stop_reason: 'refusal', parsed_output: null }).client, req)).rejects.toMatchObject({ kind: 'refused' });
    await expect(readWithClaude(fakeClient({ stop_reason: 'max_tokens', parsed_output: null }).client, req)).rejects.toMatchObject({ kind: 'unreadable' });
    await expect(readWithClaude(fakeClient({ stop_reason: 'end_turn', parsed_output: null }).client, req)).rejects.toBeInstanceOf(ReadError);
  });

  it('passes on Claude being busy', async () => {
    const err = new Anthropic.InternalServerError(529, {}, 'overloaded', new Headers());
    await expect(readWithClaude(fakeClient(err).client, req)).rejects.toMatchObject({ kind: 'busy' });
  });
});

describe('rateLimiter', () => {
  it('limits reads per window and at once', () => {
    let t = 0;
    const lim = rateLimiter({ perWindow: 2, windowMs: 1000, atOnce: 1, now: () => t });
    const first = lim.take('a');
    expect(first.ok).toBe(true);
    expect(lim.take('a').ok).toBe(false); // one already running
    if (first.ok) first.done();
    const second = lim.take('a');
    expect(second.ok).toBe(true);
    if (second.ok) second.done();
    expect(lim.take('a')).toMatchObject({ ok: false, retryAfter: 1 });
    expect(lim.take('b').ok).toBe(true);
    t = 1001;
    expect(lim.take('a').ok).toBe(true);
  });
});
