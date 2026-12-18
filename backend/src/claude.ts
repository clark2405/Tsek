/**
 * Reads a paper with Claude and turns the reply into what the app expects
 * (SheetReadOutput in frontend/src/core/types.ts).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { Item } from './items.ts';
import { boxesMessage, photoMessage, SYSTEM_PROMPT, type Image } from './prompt.ts';

export const MODEL = 'claude-opus-5-5';

/** The shape Claude must reply in. Every field is required, so the reply is always complete. */
export const Reading = z.object({
  name: z.string(),
  section: z.string(),
  answers: z.array(
    z.object({
      n: z.number().describe('The item number'),
      answer: z.string(),
      parts: z.array(z.string()),
      confidence: z.enum(['high', 'medium', 'low']),
      score: z.number(),
      reason: z.string(),
    })
  ),
});
export type Reading = z.infer<typeof Reading>;

export type ReadRequest =
  | { mode: 'photo'; items: Item[]; pages: Image[] }
  | { mode: 'boxes'; items: Item[]; boxes: { n: number; image: Image }[]; name?: Image };

/** One answer as the app takes it. */
export interface SheetAnswer {
  n: number;
  answer: string | string[];
  unclear: boolean;
  score?: number;
  reason?: string;
}

export interface SheetReading {
  name: string;
  section: string;
  answers: SheetAnswer[];
  /** Item numbers Claude did not give, or gave twice; those answers are marked unclear. */
  problems: { missing: number[]; repeated: number[] };
}

export type ReadErrorKind = 'busy' | 'refused' | 'unreadable' | 'setup';

export class ReadError extends Error {
  readonly kind: ReadErrorKind;
  /** Seconds to wait before trying again, when the API said. */
  readonly retryAfter?: number;
  constructor(kind: ReadErrorKind, message: string, retryAfter?: number) {
    super(message);
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

const rank = { high: 2, medium: 1, low: 0 } as const;

/**
 * Checks the reading against the items asked for: one answer per item,
 * nothing extra, scores within the item's points. Anything missing comes back
 * blank and unclear so the teacher sees it.
 */
export function tidyReading(reading: Reading, items: Item[], asked: number[]): SheetReading {
  const wanted = new Set(asked);
  const best = new Map<number, Reading['answers'][number]>();
  const seen = new Map<number, number>();
  for (const raw of reading.answers) {
    const a = { ...raw, n: Math.round(raw.n) };
    if (!wanted.has(a.n)) continue;
    seen.set(a.n, (seen.get(a.n) ?? 0) + 1);
    const prev = best.get(a.n);
    if (!prev || rank[a.confidence] > rank[prev.confidence]) best.set(a.n, a);
  }
  const missing = asked.filter((n) => !best.has(n));
  const repeated = asked.filter((n) => (seen.get(n) ?? 0) > 1);

  const answers: SheetAnswer[] = asked.map((n) => {
    const it = items[n - 1]!;
    const a = best.get(n);
    if (!a) return { n, answer: it.type === 'enum' ? [] : '', unclear: true };
    const out: SheetAnswer = {
      n,
      answer: it.type === 'enum' ? a.parts.map((p) => p.trim()).filter(Boolean) : a.answer.trim(),
      unclear: a.confidence === 'low' || repeated.includes(n),
    };
    if (it.type === 'essay') {
      out.score = Math.min(it.pts, Math.max(0, Number.isFinite(a.score) ? a.score : 0));
      out.reason = a.reason.trim();
    }
    return out;
  });
  return { name: reading.name.trim(), section: reading.section.trim(), answers, problems: { missing, repeated } };
}

export function askedItems(req: ReadRequest): number[] {
  return req.mode === 'boxes' ? req.boxes.map((b) => b.n) : req.items.map((_, i) => i + 1);
}

/** Calls Claude. Errors come back as ReadError so the route can answer plainly. */
export async function readWithClaude(client: Anthropic, req: ReadRequest): Promise<SheetReading> {
  const content =
    req.mode === 'photo' ? photoMessage(req.items, req.pages) : boxesMessage(req.items, req.boxes, req.name);
  let message;
  try {
    message = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If a safety check declines a paper, the API retries it on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(Reading) },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content }],
    });
  } catch (err) {
    throw toReadError(err);
  }
  if (message.stop_reason === 'refusal') throw new ReadError('refused', 'Claude declined to read this paper.');
  if (message.stop_reason === 'max_tokens') throw new ReadError('unreadable', 'The reply was cut off.');
  if (!message.parsed_output) throw new ReadError('unreadable', 'The reply could not be read.');
  return tidyReading(message.parsed_output, req.items, askedItems(req));
}

function retryAfterOf(err: InstanceType<typeof Anthropic.APIError>): number | undefined {
  const v = Number(err.headers?.get?.('retry-after'));
  return Number.isFinite(v) && v > 0 ? Math.ceil(v) : undefined;
}

export function toReadError(err: unknown): ReadError {
  if (err instanceof ReadError) return err;
  // Most specific first: OverloadedError is an InternalServerError, and
  // APIConnectionError (timeouts too) is an APIError.
  if (err instanceof Anthropic.RateLimitError) return new ReadError('busy', 'Claude is busy.', retryAfterOf(err));
  if (err instanceof Anthropic.InternalServerError) return new ReadError('busy', 'Claude is busy.', retryAfterOf(err));
  if (err instanceof Anthropic.APIConnectionError) return new ReadError('busy', 'Could not reach Claude.');
  if (err instanceof Anthropic.BadRequestError) return new ReadError('unreadable', 'Claude could not take this picture.');
  if (err instanceof Anthropic.APIError) return new ReadError('setup', `Claude API error ${err.status}`);
  return new ReadError('setup', err instanceof Error ? err.message : 'Unknown error');
}
