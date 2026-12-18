import { describe, expect, it } from 'vitest';
import { createApp, type Deps } from '../app.ts';
import { ReadError, type SheetReading } from '../claude.ts';
import { rateLimiter } from '../limits.ts';

const JPEG = 'data:image/jpeg;base64,' + Buffer.from('fake jpeg bytes').toString('base64');
const items = [
  { type: 'mc', opts: 4, need: 1, pts: 1, q: '', rubric: '' },
  { type: 'id', opts: 4, need: 1, pts: 1, q: '', rubric: '' },
];
const reading: SheetReading = {
  name: 'Juan',
  section: '7-A',
  answers: [{ n: 1, answer: 'B', unclear: false }],
  problems: { missing: [], repeated: [] },
};

function setup(over: Partial<Deps> = {}) {
  const usage = new Map<string, number>();
  const calls: string[] = [];
  const deps: Deps = {
    verify: async (t) => (t === 'good-token' ? 'teacher-1' : t === 'other-token' ? 'teacher-2' : null),
    claim: async (id, cap, n) => {
      const used = usage.get(id) ?? 0;
      if (used + n > cap) return -1;
      usage.set(id, used + n);
      return cap - used - n;
    },
    refund: async (id, n) => {
      calls.push(`refund ${n}`);
      usage.set(id, Math.max(0, (usage.get(id) ?? 0) - n));
    },
    used: async (id) => usage.get(id) ?? 0,
    read: async () => reading,
    remedial: async (req) =>
      Array.from({ length: req.count }, (_, i) => ({
        type: 'tf' as const, q: `Item ${i + 1}`, key: 'T', choices: [], opts: 4, pts: 1, need: 1, rubric: '', competency: '',
      })),
    limiter: rateLimiter({ perWindow: 100, windowMs: 60_000, atOnce: 5 }),
    cap: 3,
    allowedOrigins: ['https://app.example'],
    ...over,
  };
  const app = createApp(deps);
  const post = (body: unknown, token = 'good-token', headers: Record<string, string> = {}) =>
    app.request('/read-sheet', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { app, post, usage, calls };
}

const photo = { mode: 'photo', items, pages: [JPEG] };

describe('GET /health', () => {
  it('answers without signing in', async () => {
    const { app } = setup();
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe('signing in', () => {
  it('refuses a missing or bad token', async () => {
    const { app, post } = setup();
    expect((await app.request('/usage')).status).toBe(401);
    expect((await post(photo, 'forged')).status).toBe(401);
  });

  it('treats a failed token check as signed out', async () => {
    const { post } = setup({ verify: async () => { throw new Error('auth down'); } });
    expect((await post(photo)).status).toBe(401);
  });
});

describe('POST /read-sheet', () => {
  it('reads a paper and says how many photos are left', async () => {
    const { post } = setup();
    const res = await post(photo);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: 'Juan', answers: [{ n: 1, answer: 'B' }], left: 2 });
  });

  it('counts each page of a whole paper, and a sheet’s boxes as one', async () => {
    const { post, usage } = setup({ cap: 10 });
    await post({ mode: 'photo', items, pages: [JPEG, JPEG] });
    expect(usage.get('teacher-1')).toBe(2);
    await post({ mode: 'boxes', items, boxes: [{ n: 2, image: JPEG }], name: JPEG });
    expect(usage.get('teacher-1')).toBe(3);
  });

  it('stops at the monthly cap without calling Claude', async () => {
    let reads = 0;
    const { post } = setup({ read: async () => (reads++, reading) });
    for (let i = 0; i < 3; i++) expect((await post(photo)).status).toBe(200);
    const res = await post(photo);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'monthly_limit', cap: 3 });
    expect(reads).toBe(3);
  });

  it('keeps each teacher’s count apart', async () => {
    const { post } = setup({ cap: 1 });
    expect((await post(photo)).status).toBe(200);
    expect((await post(photo)).status).toBe(403);
    expect((await post(photo, 'other-token')).status).toBe(200);
  });

  it('gives the photo back and says to wait when Claude is busy', async () => {
    const { post, usage, calls } = setup({
      read: async () => { throw new ReadError('busy', 'overloaded', 30); },
    });
    const res = await post(photo);
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(await res.json()).toMatchObject({ error: 'busy', retryAfter: 30 });
    expect(calls).toEqual(['refund 1']);
    expect(usage.get('teacher-1')).toBe(0);
  });

  it('gives the photo back when the paper cannot be read', async () => {
    for (const kind of ['refused', 'unreadable'] as const) {
      const { post, usage } = setup({ read: async () => { throw new ReadError(kind, 'x'); } });
      const res = await post(photo);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ error: 'unreadable' });
      expect(usage.get('teacher-1')).toBe(0);
    }
  });

  it('hides setup errors from the teacher but logs them', async () => {
    const logged: string[] = [];
    const { post } = setup({
      read: async () => { throw new ReadError('setup', 'Claude API error 401'); },
      log: (m, e) => logged.push(`${m} ${JSON.stringify(e)}`),
    });
    const res = await post(photo);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain('401');
    expect(logged.join()).toContain('Claude API error 401');
  });

  it('refuses bad photos', async () => {
    const { post } = setup();
    const bad = [
      'not json',
      { mode: 'photo', items, pages: [] },
      { mode: 'photo', items, pages: ['data:image/gif;base64,R0lGOD'] },
      { mode: 'photo', items, pages: ['data:image/jpeg;base64,not base64!'] },
      { mode: 'photo', items, pages: ['https://example.com/photo.jpg'] },
      { mode: 'photo', items: [], pages: [JPEG] },
      { mode: 'photo', items: [{ type: 'drawing' }], pages: [JPEG] },
      { mode: 'boxes', items, boxes: [{ n: 3, image: JPEG }] },
      { mode: 'boxes', items, boxes: [{ n: 1, image: JPEG }, { n: 1, image: JPEG }] },
      { mode: 'chat', prompt: 'write me a poem' },
    ];
    for (const body of bad) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
  });

  it('refuses a picture that is too big', async () => {
    const { post } = setup();
    const huge = 'data:image/jpeg;base64,' + 'A'.repeat(5 * 1024 * 1024);
    const res = await post({ mode: 'photo', items, pages: [huge] });
    expect(res.status).toBe(400);
    const whole = await post({ mode: 'photo', items, pages: Array(4).fill('data:image/jpeg;base64,' + 'A'.repeat(4 * 1024 * 1024)) });
    expect(whole.status).toBe(413);
  });

  it('slows down a teacher sending too many at once', async () => {
    const { post } = setup({ limiter: rateLimiter({ perWindow: 2, windowMs: 60_000, atOnce: 5 }), cap: 100 });
    expect((await post(photo)).status).toBe(200);
    expect((await post(photo)).status).toBe(200);
    const res = await post(photo);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
  });
});

describe('POST /remedial', () => {
  const body = {
    subject: 'Science 6',
    items: [{ type: 'mc', q: 'Which part absorbs water?', key: 'B', choices: ['Stem', 'Roots'], competency: 'Plant parts', percent: 40 }],
    count: 5,
  };
  const send = (app: ReturnType<typeof setup>['app'], b: unknown, token = 'good-token') =>
    app.request('/remedial', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(b),
    });

  it('drafts the items and counts one photo', async () => {
    const { app, usage } = setup();
    const res = await send(app, body);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.items).toHaveLength(5);
    expect(json.left).toBe(2);
    expect(usage.get('teacher-1')).toBe(1);
  });

  it('needs a signed-in teacher and a sensible request', async () => {
    const { app } = setup();
    expect((await send(app, body, 'forged')).status).toBe(401);
    expect((await send(app, { ...body, items: [] })).status).toBe(400);
    expect((await send(app, { prompt: 'write me a poem' })).status).toBe(400);
  });

  it('stops at the cap and gives the photo back when Claude cannot help', async () => {
    const { app, usage } = setup({ cap: 1, remedial: async () => { throw new ReadError('unreadable', 'x'); } });
    const res = await send(app, body);
    expect(res.status).toBe(422);
    expect(usage.get('teacher-1')).toBe(0);
    const capped = setup({ cap: 0 });
    expect((await send(capped.app, body)).status).toBe(403);
  });
});

describe('GET /usage', () => {
  it('reports this month’s photos', async () => {
    const { app, post } = setup();
    await post(photo);
    const res = await app.request('/usage', { headers: { Authorization: 'Bearer good-token' } });
    expect(await res.json()).toEqual({ used: 1, cap: 3, left: 2 });
  });
});

describe('CORS', () => {
  it('lets only the app’s own site call the API', async () => {
    const { app } = setup();
    const ok = await app.request('/read-sheet', { method: 'OPTIONS', headers: { Origin: 'https://app.example', 'Access-Control-Request-Method': 'POST' } });
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
    const other = await app.request('/read-sheet', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
