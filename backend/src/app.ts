/**
 * Tsek's API. The browser does everything else straight with Supabase; this
 * server only reads papers with Claude, because that needs the Claude API key
 * and has to be counted against each teacher's monthly photos.
 *
 *   GET  /health      is the server up
 *   GET  /usage       this month's photos: used, cap, left
 *   POST /read-sheet  read one paper (whole photo, or the written boxes of a Tsek sheet)
 *   POST /remedial    draft a short remedial quiz from the items a class found hardest
 */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { ReadError, type ReadRequest, type SheetReading } from './claude.ts';
import { Item } from './items.ts';
import type { RateLimiter } from './limits.ts';
import type { Image } from './prompt.ts';
import { RemedialBody, type DraftItem, type RemedialRequest } from './remedial.ts';

export interface Deps {
  /** The teacher's id from their Supabase access token, or null if it is not valid. */
  verify(token: string): Promise<string | null>;
  /** Counts `n` photos; returns photos left, or -1 (counting nothing) if over the cap. */
  claim(teacherId: string, cap: number, n: number): Promise<number>;
  refund(teacherId: string, n: number): Promise<void>;
  used(teacherId: string): Promise<number>;
  read(req: ReadRequest): Promise<SheetReading>;
  remedial(req: RemedialRequest): Promise<DraftItem[]>;
  limiter: RateLimiter;
  /** Photos each teacher may have read per month. */
  cap: number;
  /** Where the app is served from, e.g. https://example.github.io */
  allowedOrigins: string[];
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

const MAX_BODY = 14 * 1024 * 1024;
const MAX_PAGE_B64 = 4 * 1024 * 1024;
const MAX_BOX_B64 = 400 * 1024;

const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

function dataUrl(maxB64: number) {
  return z
    .string()
    .max(maxB64 + 40)
    .transform((s, ctx): Image => {
      const m = DATA_URL.exec(s);
      if (!m || m[2]!.length > maxB64) {
        ctx.addIssue({ code: 'custom', message: 'not a JPEG, PNG or WebP picture of a usable size' });
        return z.NEVER;
      }
      return { mediaType: m[1] as Image['mediaType'], data: m[2]! };
    });
}

const Body = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('photo'),
    items: z.array(Item).min(1).max(200),
    pages: z.array(dataUrl(MAX_PAGE_B64)).min(1).max(4),
  }),
  z.object({
    mode: z.literal('boxes'),
    items: z.array(Item).min(1).max(200),
    boxes: z
      .array(z.object({ n: z.number().int().min(1), image: dataUrl(MAX_BOX_B64) }))
      .min(1)
      .max(100),
    name: dataUrl(MAX_BOX_B64).optional(),
  }),
]);

/** How many photos a request counts as: each page of a whole paper; one for a sheet's boxes. */
export function photosIn(req: ReadRequest): number {
  return req.mode === 'photo' ? req.pages.length : 1;
}

type Vars = { Variables: { teacherId: string } };

function fail(c: Context, status: 400 | 401 | 403 | 413 | 422 | 429 | 502 | 503, error: string, message: string, extra: object = {}) {
  return c.json({ error, message, ...extra }, status);
}

export function createApp(deps: Deps) {
  const app = new Hono<Vars>();
  const log = deps.log ?? (() => {});

  app.use(
    '*',
    cors({
      origin: (origin) => (deps.allowedOrigins.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    })
  );

  app.get('/health', (c) => c.json({ ok: true }));

  // Everything below needs a signed-in teacher.
  app.use('/usage', auth);
  app.use('/read-sheet', auth);
  app.use('/remedial', auth);
  async function auth(c: Context<Vars>, next: () => Promise<void>) {
    const h = c.req.header('Authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
    const teacherId = token ? await deps.verify(token).catch(() => null) : null;
    if (!teacherId) return fail(c, 401, 'signed_out', 'Sign in again to read papers.');
    c.set('teacherId', teacherId);
    await next();
  }

  app.get('/usage', async (c) => {
    const used = await deps.used(c.get('teacherId'));
    return c.json({ used, cap: deps.cap, left: Math.max(0, deps.cap - used) });
  });

  app.post(
    '/read-sheet',
    bodyLimit({
      maxSize: MAX_BODY,
      onError: (c) => fail(c, 413, 'too_big', 'The pictures are too big. Take the photo again.'),
    }),
    async (c) => {
      const raw = await c.req.json().catch(() => null);
      const parsed = Body.safeParse(raw);
      if (!parsed.success) return fail(c, 400, 'bad_request', 'That request could not be read.');
      const req = parsed.data as ReadRequest;
      if (req.mode === 'boxes') {
        const ns = req.boxes.map((b) => b.n);
        if (ns.some((n) => n > req.items.length) || new Set(ns).size !== ns.length) {
          return fail(c, 400, 'bad_request', 'The boxes do not match the exam’s items.');
        }
      }

      return counted(c, photosIn(req), {
        limit: `You have used this month’s ${deps.cap} photos. Bubbles on Tsek sheets are still read on your phone.`,
        unreadable: 'Tsek could not read this paper. Retake the photo, or type the answers.',
        run: () => deps.read(req),
      });
    }
  );

  app.post('/remedial', bodyLimit({ maxSize: 256 * 1024, onError: (c) => fail(c, 413, 'too_big', 'Too much to send at once.') }), async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = RemedialBody.safeParse(raw);
    if (!parsed.success) return fail(c, 400, 'bad_request', 'That request could not be read.');
    const req = parsed.data;
    // A quiz counts as one photo against the month's cap.
    return counted(c, 1, {
      limit: `You have used this month’s ${deps.cap} photos, and a remedial quiz counts as one. You can still make a retake of the same items.`,
      unreadable: 'Claude could not write this quiz. Try again, or make a retake of the same items.',
      run: async () => ({ items: await deps.remedial(req) }),
    });
  });

  /**
   * Runs one Claude call for the signed-in teacher: within the rate limit,
   * counted against the monthly cap, and given back if the call fails.
   */
  async function counted(
    c: Context<Vars>,
    n: number,
    o: { limit: string; unreadable: string; run: () => Promise<object> }
  ) {
    const teacherId = c.get('teacherId');
    const slot = deps.limiter.take(teacherId);
    if (!slot.ok) {
      c.header('Retry-After', String(slot.retryAfter));
      return fail(c, 429, 'slow_down', 'Too many at once. Wait a moment, then try again.', {
        retryAfter: slot.retryAfter,
      });
    }
    try {
      const left = await deps.claim(teacherId, deps.cap, n);
      if (left < 0) return fail(c, 403, 'monthly_limit', o.limit, { cap: deps.cap });
      try {
        const out = await o.run();
        return c.json({ ...out, left });
      } catch (err) {
        await deps.refund(teacherId, n).catch((e) => log('refund failed', { teacherId, error: String(e) }));
        const e = err instanceof ReadError ? err : new ReadError('setup', String(err));
        if (e.kind === 'busy') {
          const wait = e.retryAfter ?? 20;
          c.header('Retry-After', String(wait));
          return fail(c, 503, 'busy', 'Claude is busy right now. Tsek will try again shortly.', { retryAfter: wait });
        }
        if (e.kind === 'refused' || e.kind === 'unreadable') return fail(c, 422, 'unreadable', o.unreadable);
        log('claude call failed', { teacherId, route: c.req.path, error: e.message });
        return fail(c, 502, 'server_error', 'Something went wrong on Tsek’s side. Try again later.');
      }
    } finally {
      slot.done();
    }
  }

  app.notFound((c) => fail(c as Context, 400, 'not_found', 'No such route.'));
  app.onError((err, c) => {
    log('unhandled', { error: String(err) });
    return c.json({ error: 'server_error', message: 'Something went wrong on Tsek’s side.' }, 500);
  });
  return app;
}
