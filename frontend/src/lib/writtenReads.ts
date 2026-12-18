/**
 * Written answers on Tsek sheets, read by Claude through the backend.
 *
 * Bubbles are read on the phone at once; the pictures of the written boxes
 * wait here until there is signal, then go to POST /read-sheet. The answers
 * fill in the paper whether it is still open or already saved, but only rows
 * the teacher has not filled in or marked themselves.
 */
import { auto } from '../core/scoring';
import type { Exam, ResultRow } from '../core/types';
import type { SyncStore } from './sync';
import { ReadApiError, type ReadBody, type ReadSheetReply } from './readApi';

export type WrittenStatus = 'waiting' | 'reading' | 'done' | 'failed';

export interface WrittenJob {
  id: string;
  /** The paper these boxes belong to (its result id, saved or not yet). */
  resultId: string;
  examId: string;
  /** 0-based item indexes being read. */
  indexes: number[];
  /** Dropped once the answers are in, to free space. */
  body?: ReadBody;
  status: WrittenStatus;
  message?: string;
  reply?: ReadSheetReply;
  /** Set once the answers were put into the saved paper. */
  applied?: boolean;
  createdAt: number;
  nextTryAt?: number;
  tries: number;
}

/**
 * Puts Claude's answers into the rows the teacher has left alone: blank, not
 * marked by hand. Returns the same array when nothing changed.
 */
export function applyWrittenAnswers(
  exam: Exam,
  rows: ResultRow[],
  reply: ReadSheetReply,
  indexes: number[]
): { rows: ResultRow[]; changed: boolean } {
  const wanted = new Set(indexes);
  const byIndex = new Map((reply.answers ?? []).map((a) => [Number(a.n) - 1, a]));
  let changed = false;
  const next = rows.map((row, i) => {
    const a = byIndex.get(i);
    const it = exam.items[i];
    if (!a || !it || !wanted.has(i) || row.over || String(row.ans || '').trim() !== '') return row;
    const ans = Array.isArray(a.answer) ? a.answer.join(', ') : String(a.answer ?? '');
    const ai = it.type === 'essay' && a.score != null && Number.isFinite(Number(a.score)) ? Number(a.score) : null;
    if (!ans.trim() && ai == null) return row;
    const s = auto(it, ans, exam.lenient, { ai });
    changed = true;
    return {
      ...row,
      ans,
      ai,
      reason: it.type === 'essay' ? String(a.reason || '') : row.reason || '',
      earned: s.earned,
      // Marked as Claude's so the teacher can tell what to check.
      flag: a.unclear ? 'unclear' : s.flag || 'ai',
    } satisfies ResultRow;
  });
  return { rows: changed ? next : rows, changed };
}

const MAX_TRIES = 6;
const DAY = 24 * 60 * 60 * 1000;

export class WrittenReads {
  private jobs: WrittenJob[];
  private running = false;
  private listeners = new Set<() => void>();

  constructor(
    private readonly send: (body: ReadBody) => Promise<ReadSheetReply>,
    private readonly store: SyncStore,
    private readonly key: string,
    /** Called when a job's answers arrive; returns true if it put them into a saved paper. */
    private readonly onDone: (job: WrittenJob) => boolean,
    private readonly now: () => number = () => Date.now()
  ) {
    this.jobs = this.load();
    // A read cut off when the app closed starts again.
    this.jobs = this.jobs.map((j) => (j.status === 'reading' ? { ...j, status: 'waiting' } : j));
    this.prune();
  }

  list(): WrittenJob[] {
    return this.jobs;
  }

  forResult(resultId: string): WrittenJob[] {
    return this.jobs.filter((j) => j.resultId === resultId);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  add(job: Omit<WrittenJob, 'status' | 'createdAt' | 'tries'>): void {
    this.jobs = [...this.jobs.filter((j) => j.id !== job.id), { ...job, status: 'waiting', createdAt: this.now(), tries: 0 }];
    this.changed();
  }

  /** The saved paper took the answers (or was deleted): the pictures can go. */
  markApplied(id: string): void {
    this.update(id, { applied: true, body: undefined });
  }

  /** Sends what is waiting, one at a time. */
  async process(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const t = this.now();
        const job = this.jobs.find((j) => j.status === 'waiting' && j.body && (j.nextTryAt ?? 0) <= t);
        if (!job) break;
        this.update(job.id, { status: 'reading', message: undefined });
        try {
          const reply = await this.send(job.body!);
          this.update(job.id, { status: 'done', reply, message: undefined });
          const done = this.jobs.find((j) => j.id === job.id)!;
          if (this.onDone(done)) this.markApplied(job.id);
        } catch (err) {
          const e = err instanceof ReadApiError ? err : new ReadApiError('server_error', 'Couldn’t read it');
          const tries = job.tries + (e.code === 'offline' ? 0 : 1);
          if (e.canRetry && tries < MAX_TRIES) {
            const wait = e.code === 'offline' || e.code === 'signed_out' ? undefined : (e.retryAfter ?? 15 * 2 ** tries) * 1000;
            this.update(job.id, { status: 'waiting', tries, message: e.message, nextTryAt: wait ? t + wait : undefined });
            // Offline or signed out: every other job would fail the same way.
            if (e.code === 'offline' || e.code === 'signed_out') break;
          } else {
            this.update(job.id, { status: 'failed', tries, message: e.message });
          }
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** When the next waiting job may be tried, if one is waiting on a timer. */
  nextWake(): number | null {
    const times = this.jobs.filter((j) => j.status === 'waiting' && j.nextTryAt).map((j) => j.nextTryAt!);
    return times.length ? Math.min(...times) : null;
  }

  private update(id: string, patch: Partial<WrittenJob>) {
    this.jobs = this.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j));
    this.changed();
  }

  private prune() {
    const t = this.now();
    this.jobs = this.jobs.filter((j) =>
      j.status === 'waiting' || j.status === 'reading' ? t - j.createdAt < 14 * DAY : t - j.createdAt < 3 * DAY
    );
  }

  private changed() {
    this.save();
    for (const fn of this.listeners) fn();
  }

  private load(): WrittenJob[] {
    try {
      const raw = this.store.get(this.key);
      const parsed = raw ? (JSON.parse(raw) as WrittenJob[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private save() {
    try {
      this.store.set(this.key, JSON.stringify(this.jobs));
    } catch {
      // Phone storage full: the queue still works until the app is closed.
    }
  }
}
