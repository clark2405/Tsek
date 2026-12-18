/**
 * The app's side of the backend's POST /read-sheet: Claude reads written
 * answers, and papers that are not Tsek sheets. Needs VITE_API_URL and a
 * signed-in Supabase account; guests and preview sign-in never send pictures.
 */
import { enumKeys, itemMax } from '../core/scoring';
import type { Exam, ExamItem, ReviewCrops, SheetReadOutput } from '../core/types';
import { supabase } from './supabase';

export const READ_API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');

/** True when this build can send pictures to Tsek's server at all. */
export const isReadApiConfigured = Boolean(READ_API_URL) && Boolean(supabase);

export type ReadApiErrorCode =
  | 'offline'
  | 'signed_out'
  | 'busy'
  | 'slow_down'
  | 'monthly_limit'
  | 'unreadable'
  | 'too_big'
  | 'bad_request'
  | 'server_error';

export class ReadApiError extends Error {
  readonly code: ReadApiErrorCode;
  readonly retryAfter?: number;
  constructor(code: ReadApiErrorCode, message: string, retryAfter?: number) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
  }
  /** Worth sending the same pictures again later. */
  get canRetry(): boolean {
    return this.code === 'offline' || this.code === 'busy' || this.code === 'slow_down' || this.code === 'signed_out' || this.code === 'server_error';
  }
}

export interface ReadSheetReply extends SheetReadOutput {
  problems?: { missing: number[]; repeated: number[] };
  left?: number;
}

/** Each item as the server needs it to write the prompt. */
export function itemsForApi(exam: Exam) {
  return exam.items.map((it) => ({
    type: it.type,
    opts: Number(it.opts) || 4,
    need: it.type === 'enum' ? Number(it.need) || enumKeys(it).length || 1 : 1,
    pts: itemMax(it),
    q: (it.q || '').slice(0, 2000),
    rubric: (it.rubric || '').slice(0, 2000),
  }));
}

/** The written boxes of a Tsek sheet. `indexes` are 0-based item indexes. */
export function boxesBody(exam: Exam, crops: ReviewCrops, indexes: number[], withName: boolean) {
  return {
    mode: 'boxes' as const,
    items: itemsForApi(exam),
    boxes: indexes.filter((i) => crops.items[i]).map((i) => ({ n: i + 1, image: crops.items[i]! })),
    ...(withName && crops.name ? { name: crops.name } : {}),
  };
}

export function photoBody(exam: Exam, pages: string[]) {
  return { mode: 'photo' as const, items: itemsForApi(exam), pages };
}

export type ReadBody = ReturnType<typeof boxesBody> | ReturnType<typeof photoBody>;

async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function postReadSheet(body: ReadBody): Promise<ReadSheetReply> {
  if (!isReadApiConfigured) throw new ReadApiError('bad_request', 'Reading handwriting is not switched on.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ReadApiError('offline', 'No signal. Tsek will read it when you are back online.');
  }
  const token = await accessToken();
  if (!token) throw new ReadApiError('signed_out', 'Sign in again to read written answers.');
  return sendReadSheet(READ_API_URL, token, body, fetch);
}

const KNOWN: ReadApiErrorCode[] = ['signed_out', 'busy', 'slow_down', 'monthly_limit', 'unreadable', 'too_big', 'bad_request'];

/** The request itself, and what each answer from the server means. */
export async function sendReadSheet(
  url: string,
  token: string,
  body: ReadBody,
  fetchImpl: typeof fetch
): Promise<ReadSheetReply> {
  return sendJson<ReadSheetReply>(`${url}/read-sheet`, token, body, fetchImpl);
}

async function sendJson<T>(url: string, token: string, body: unknown, fetchImpl: typeof fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ReadApiError('offline', 'Could not reach Tsek’s server. Tsek will try again.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; retryAfter?: number };
  if (res.ok) return data as T;
  const code: ReadApiErrorCode = KNOWN.includes(data.error as ReadApiErrorCode) ? (data.error as ReadApiErrorCode) : 'server_error';
  const retryAfter = Number(res.headers.get('Retry-After')) || data.retryAfter;
  throw new ReadApiError(code, data.message || 'Couldn’t read it', retryAfter || undefined);
}

/** What the server needs to draft a remedial quiz: the hardest items and how the class did. */
export function remedialBody(exam: Exam, hard: Array<{ index: number; percent: number }>, count: number) {
  return {
    subject: exam.subject,
    title: exam.title,
    count,
    items: hard.map(({ index, percent }) => {
      const it = exam.items[index]!;
      return {
        type: it.type,
        q: it.q || '',
        key: it.type === 'enum' ? enumKeys(it).join(', ') : String(it.key || ''),
        choices: it.type === 'mc' ? (it.choices ?? []).slice(0, Number(it.opts) || 4) : [],
        competency: it.competency || '',
        percent: Math.round(percent),
      };
    }),
  };
}

export async function postRemedial(
  body: ReturnType<typeof remedialBody>
): Promise<{ items: ExamItem[]; left: number }> {
  if (!isReadApiConfigured) throw new ReadApiError('bad_request', 'Drafting with Claude is not switched on.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ReadApiError('offline', 'No signal. Try again when you are back online.');
  }
  const token = await accessToken();
  if (!token) throw new ReadApiError('signed_out', 'Sign in again to draft with Claude.');
  return sendJson(`${READ_API_URL}/remedial`, token, body, fetch);
}
