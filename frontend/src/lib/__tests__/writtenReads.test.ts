// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Exam, ResultRow } from '../../core/types';
import { boxesBody, ReadApiError, sendReadSheet, type ReadBody, type ReadSheetReply } from '../readApi';
import { applyWrittenAnswers, WrittenReads, type WrittenJob } from '../writtenReads';

const exam: Exam = {
  id: 'e1',
  title: 'Science',
  subject: '',
  section: '',
  lenient: true,
  at: 1,
  items: [
    { type: 'mc', key: 'A', pts: 1, opts: 4, need: 1, q: '', rubric: '' },
    { type: 'id', key: 'photosynthesis', pts: 1, opts: 4, need: 1, q: '', rubric: '' },
    { type: 'enum', key: 'petal, sepal', pts: 1, opts: 4, need: 2, q: '', rubric: '' },
    { type: 'essay', key: '', pts: 5, opts: 4, need: 1, q: 'Why?', rubric: 'Clear' },
  ],
};
const blank = (): ResultRow[] => exam.items.map(() => ({ ans: '', earned: 0 }));
const reply: ReadSheetReply = {
  name: 'Juan',
  section: '7-A',
  answers: [
    { n: 2, answer: 'photosynthesis', unclear: false },
    { n: 3, answer: ['petal', 'sepal'], unclear: false },
    { n: 4, answer: 'Plants make food', unclear: false, score: 4, reason: 'Clear.' },
  ],
};

describe('applyWrittenAnswers', () => {
  it('fills blank written rows and marks them as Claude’s', () => {
    const { rows, changed } = applyWrittenAnswers(exam, blank(), reply, [1, 2, 3]);
    expect(changed).toBe(true);
    expect(rows[1]).toMatchObject({ ans: 'photosynthesis', earned: 1, flag: 'ai' });
    expect(rows[2]).toMatchObject({ ans: 'petal, sepal', earned: 2 });
    expect(rows[3]).toMatchObject({ ans: 'Plants make food', ai: 4, earned: 4, flag: 'ai', reason: 'Clear.' });
    expect(rows[0]).toEqual({ ans: '', earned: 0 });
  });

  it('leaves alone what the teacher typed or marked', () => {
    const rows = blank();
    rows[1] = { ans: 'fotosintesis', earned: 1 };
    rows[3] = { ans: '', earned: 3, over: true };
    const out = applyWrittenAnswers(exam, rows, reply, [1, 2, 3]);
    expect(out.rows[1]).toEqual({ ans: 'fotosintesis', earned: 1 });
    expect(out.rows[3]).toEqual({ ans: '', earned: 3, over: true });
    expect(out.rows[2]?.ans).toBe('petal, sepal');
  });

  it('only fills the items that were sent', () => {
    expect(applyWrittenAnswers(exam, blank(), reply, [1]).rows[2]).toEqual({ ans: '', earned: 0 });
  });

  it('keeps an unsure reading marked as hard to read', () => {
    const out = applyWrittenAnswers(exam, blank(), { answers: [{ n: 2, answer: 'fotosinthesis', unclear: true }] }, [1]);
    expect(out.rows[1]?.flag).toBe('unclear');
  });

  it('changes nothing when nothing was read', () => {
    const rows = blank();
    expect(applyWrittenAnswers(exam, rows, { answers: [{ n: 2, answer: '', unclear: false }] }, [1]).rows).toBe(rows);
  });
});

describe('boxesBody', () => {
  it('sends only the boxes asked for, numbered from 1', () => {
    const body = boxesBody(exam, { name: 'data:image/jpeg;base64,Tg==', items: { 1: 'data:image/jpeg;base64,QQ==', 2: 'data:image/jpeg;base64,Qg==' } }, [1, 2], true);
    expect(body.boxes.map((b) => b.n)).toEqual([2, 3]);
    expect(body.name).toBeDefined();
    expect(body.items[2]).toMatchObject({ type: 'enum', need: 2 });
    expect(body.items[3]).toMatchObject({ type: 'essay', pts: 5, q: 'Why?' });
  });
});

describe('sendReadSheet', () => {
  const body = boxesBody(exam, { items: { 1: 'data:image/jpeg;base64,QQ==' } }, [1], false);
  const answer = (status: number, json: object, headers: Record<string, string> = {}) =>
    (async () => new Response(JSON.stringify(json), { status, headers })) as unknown as typeof fetch;

  it('sends the token and returns the reading', async () => {
    let seen: RequestInit | undefined;
    const f = (async (_url: string, init: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify(reply), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sendReadSheet('https://api.example', 'tok', body, f)).toMatchObject({ name: 'Juan' });
    expect((seen?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('says what went wrong and whether to try again', async () => {
    const cases: Array<[number, object, Record<string, string>, string, boolean]> = [
      [503, { error: 'busy', message: 'Claude is busy' }, { 'Retry-After': '20' }, 'busy', true],
      [403, { error: 'monthly_limit', message: 'Used up' }, {}, 'monthly_limit', false],
      [422, { error: 'unreadable', message: 'Could not read' }, {}, 'unreadable', false],
      [401, { error: 'signed_out', message: 'Sign in' }, {}, 'signed_out', true],
      [500, { nonsense: true }, {}, 'server_error', true],
    ];
    for (const [status, json, headers, code, retry] of cases) {
      const err = await sendReadSheet('u', 't', body, answer(status, json, headers)).catch((e) => e);
      expect(err).toBeInstanceOf(ReadApiError);
      expect(err.code).toBe(code);
      expect(err.canRetry).toBe(retry);
    }
    const busy = await sendReadSheet('u', 't', body, answer(503, { error: 'busy' }, { 'Retry-After': '20' })).catch((e) => e);
    expect(busy.retryAfter).toBe(20);
  });

  it('treats no connection as offline', async () => {
    const f = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(sendReadSheet('u', 't', body, f)).rejects.toMatchObject({ code: 'offline' });
  });
});

describe('WrittenReads', () => {
  function setup(send: (b: ReadBody) => Promise<ReadSheetReply>, onDone: (j: WrittenJob) => boolean = () => false) {
    const storage = new Map<string, string>();
    let now = 1_000_000;
    const store = { get: (k: string) => storage.get(k) ?? null, set: (k: string, v: string) => void storage.set(k, v) };
    const make = () => new WrittenReads(send, store, 'reads', onDone, () => now);
    return { make, storage, tick: (ms: number) => (now += ms) };
  }
  const job = (id: string) => ({
    id,
    resultId: 'r1',
    examId: 'e1',
    indexes: [1],
    body: boxesBody(exam, { items: { 1: 'data:image/jpeg;base64,QQ==' } }, [1], false),
  });

  it('waits while offline, keeps the job across a restart, and sends it later', async () => {
    let online = false;
    const t = setup(async () => {
      if (!online) throw new ReadApiError('offline', 'No signal');
      return reply;
    });
    const a = t.make();
    a.add(job('j1'));
    await a.process();
    expect(a.list()[0]).toMatchObject({ status: 'waiting', tries: 0 });

    const b = t.make();
    expect(b.list()).toHaveLength(1);
    online = true;
    await b.process();
    expect(b.list()[0]).toMatchObject({ status: 'done', reply: { name: 'Juan' } });
  });

  it('puts the answers into a saved paper and drops the pictures', async () => {
    const t = setup(async () => reply, () => true);
    const q = t.make();
    q.add(job('j1'));
    await q.process();
    expect(q.list()[0]).toMatchObject({ status: 'done', applied: true });
    expect(q.list()[0]?.body).toBeUndefined();
    expect(t.storage.get('reads')).not.toContain('base64');
  });

  it('waits as long as the server asks when Claude is busy', async () => {
    let busy = true;
    const t = setup(async () => {
      if (busy) throw new ReadApiError('busy', 'Claude is busy', 30);
      return reply;
    });
    const q = t.make();
    q.add(job('j1'));
    await q.process();
    expect(q.list()[0]?.status).toBe('waiting');
    expect(q.nextWake()).toBe(1_000_000 + 30_000);
    busy = false;
    await q.process();
    expect(q.list()[0]?.status).toBe('waiting');
    t.tick(30_000);
    await q.process();
    expect(q.list()[0]?.status).toBe('done');
  });

  it('gives up on a paper that cannot be read, or the monthly limit', async () => {
    const t = setup(async () => {
      throw new ReadApiError('monthly_limit', 'Used up');
    });
    const q = t.make();
    q.add(job('j1'));
    await q.process();
    expect(q.list()[0]).toMatchObject({ status: 'failed', message: 'Used up' });
  });

  it('starts again a read that was cut off when the app closed', () => {
    const t = setup(async () => reply);
    t.storage.set('reads', JSON.stringify([{ ...job('j1'), status: 'reading', createdAt: 1_000_000, tries: 0 }]));
    expect(t.make().list()[0]?.status).toBe('waiting');
  });

  it('forgets old jobs', () => {
    const t = setup(async () => reply);
    t.storage.set('reads', JSON.stringify([{ ...job('j1'), status: 'done', createdAt: 1_000_000 - 4 * 86_400_000, tries: 0 }]));
    expect(t.make().list()).toEqual([]);
  });
});
