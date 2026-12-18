/**
 * Keeps a signed-in teacher's exams, results and class lists in step with Supabase.
 *
 * The phone's copy (localStorage) is what the app reads; this file sends
 * changes up and brings other phones' changes down. Every change goes into an
 * outbox kept on the phone, so work done without signal is sent when signal
 * comes back, even after the app is closed and opened again.
 *
 * - Changes are found by comparing the lists before and after (`diffChanges`),
 *   so every way of editing is covered without each one having to remember.
 * - The outbox keeps one entry per exam or result: the latest change.
 * - Exams are sent before results, because a result needs its exam.
 * - Deletes are sent as tombstones so other phones remove the item too.
 * - The server keeps whichever change was made last on any phone
 *   (`client_at`). Anything still waiting in this phone's outbox wins over
 *   what comes down, since it will be sent next; everything else is replaced
 *   by the server's copy.
 */
import type { ClassList, Exam, ExamItem, ExamResult, ResultRow } from '../core/types';

export type SyncKind = 'exam' | 'result' | 'classList';

/** What is synced. Class lists are optional so older callers need not pass them. */
export interface SyncData {
  exams: Exam[];
  results: ExamResult[];
  classLists?: ClassList[];
}

export interface OutboxEntry {
  kind: SyncKind;
  id: string;
  /** When the change was made on this phone (ms). */
  clientAt: number;
  deleted: boolean;
  exam?: Exam;
  result?: ExamResult;
  classList?: ClassList;
}

/** A row of `public.exams` as the app sends and reads it. */
export interface ExamRecord {
  id: string;
  title: string;
  subject: string;
  section: string;
  lenient: boolean;
  has_questions: boolean;
  items: ExamItem[];
  quarter?: number | null;
  component?: 'ww' | 'pt' | 'qa' | null;
  at: number;
  client_at: number;
  deleted_at: string | null;
  updated_at?: string;
}

/** A row of `public.results` as the app sends and reads it. */
export interface ResultRecord {
  id: string;
  exam_id: string;
  name: string;
  section: string;
  rows: ResultRow[];
  total: number;
  max: number;
  at: number;
  client_at: number;
  deleted_at: string | null;
  updated_at?: string;
}

/** A row of `public.class_lists` as the app sends and reads it. */
export interface ClassListRecord {
  id: string;
  section: string;
  names: string[];
  at: number;
  client_at: number;
  deleted_at: string | null;
  updated_at?: string;
}

export interface PullPage {
  exams: ExamRecord[];
  results: ResultRecord[];
  classLists?: ClassListRecord[];
}

/** What the engine needs from the server; Supabase in the app, a fake in tests. */
export interface SyncRemote {
  pushExams(rows: ExamRecord[]): Promise<void>;
  pushResults(rows: ResultRecord[]): Promise<void>;
  pushClassLists?(rows: ClassListRecord[]): Promise<void>;
  /** Rows changed at or after `since` (server time, ISO), oldest first. */
  pull(since: string | null): Promise<PullPage>;
}

export interface SyncStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/**
 * A delete sends a blank marker, not the exam or paper: the content leaves the
 * server at once, and only the id stays (up to 30 days) so other phones hear of it.
 */
export function examToRecord(exam: Exam, clientAt: number, deleted: boolean): ExamRecord {
  if (deleted) {
    return {
      id: exam.id,
      title: '',
      subject: '',
      section: '',
      lenient: true,
      has_questions: false,
      items: [],
      at: 0,
      client_at: clientAt,
      deleted_at: new Date(clientAt).toISOString(),
    };
  }
  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    section: exam.section,
    lenient: exam.lenient,
    has_questions: !!exam.hasQuestions,
    items: exam.items,
    quarter: exam.quarter && exam.quarter >= 1 && exam.quarter <= 4 ? exam.quarter : null,
    component: exam.component ?? null,
    at: exam.at || 0,
    client_at: clientAt,
    deleted_at: null,
  };
}

export function recordToExam(row: ExamRecord): Exam {
  const exam: Exam = {
    id: row.id,
    title: row.title ?? '',
    subject: row.subject ?? '',
    section: row.section ?? '',
    lenient: row.lenient ?? true,
    at: Number(row.at) || Number(row.client_at) || 0,
    items: Array.isArray(row.items) ? row.items : [],
  };
  if (row.has_questions) exam.hasQuestions = true;
  if (row.quarter) exam.quarter = Number(row.quarter);
  if (row.component) exam.component = row.component;
  return exam;
}

export function resultToRecord(result: ExamResult, clientAt: number, deleted: boolean): ResultRecord {
  if (deleted) {
    return {
      id: result.id,
      exam_id: result.examId,
      name: '',
      section: '',
      rows: [],
      total: 0,
      max: 0,
      at: 0,
      client_at: clientAt,
      deleted_at: new Date(clientAt).toISOString(),
    };
  }
  return {
    id: result.id,
    exam_id: result.examId,
    name: result.name,
    section: result.section,
    rows: result.rows,
    total: Number(result.total) || 0,
    max: Number(result.max) || 0,
    at: result.at || 0,
    client_at: clientAt,
    deleted_at: null,
  };
}

export function recordToResult(row: ResultRecord): ExamResult {
  return {
    id: row.id,
    examId: row.exam_id,
    name: row.name ?? '',
    section: row.section ?? '',
    at: Number(row.at) || Number(row.client_at) || 0,
    rows: Array.isArray(row.rows) ? row.rows : [],
    total: Number(row.total) || 0,
    max: Number(row.max) || 0,
  };
}

export function classListToRecord(list: ClassList, clientAt: number, deleted: boolean): ClassListRecord {
  return {
    id: list.id,
    section: deleted ? '' : list.section,
    names: deleted ? [] : list.names,
    at: deleted ? 0 : list.at || 0,
    client_at: clientAt,
    deleted_at: deleted ? new Date(clientAt).toISOString() : null,
  };
}

export function recordToClassList(row: ClassListRecord): ClassList {
  return {
    id: row.id,
    section: row.section ?? '',
    names: Array.isArray(row.names) ? row.names.map(String) : [],
    at: Number(row.at) || Number(row.client_at) || 0,
  };
}

// ---------------------------------------------------------------------------
// Outbox
// ---------------------------------------------------------------------------

const keyOf = (e: { kind: SyncKind; id: string }) => `${e.kind}:${e.id}`;

/** Adds changes, keeping only the latest one per exam or result. */
export function enqueue(outbox: OutboxEntry[], changes: OutboxEntry[]): OutboxEntry[] {
  if (changes.length === 0) return outbox;
  const byKey = new Map(outbox.map((e) => [keyOf(e), e]));
  for (const c of changes) {
    const prev = byKey.get(keyOf(c));
    if (!prev || c.clientAt >= prev.clientAt) byKey.set(keyOf(c), c);
  }
  return [...byKey.values()];
}

/**
 * The changes between two versions of the lists. The store replaces an
 * object whenever it changes it, so an object that is not the same one as
 * before has changed.
 */
export function diffChanges(prev: SyncData, next: SyncData, clientAt: number): OutboxEntry[] {
  const out: OutboxEntry[] = [];
  const prevExams = new Map(prev.exams.map((e) => [e.id, e]));
  const nextExamIds = new Set<string>();
  for (const e of next.exams) {
    nextExamIds.add(e.id);
    if (prevExams.get(e.id) !== e) out.push({ kind: 'exam', id: e.id, clientAt, deleted: false, exam: e });
  }
  for (const e of prev.exams) {
    if (!nextExamIds.has(e.id)) out.push({ kind: 'exam', id: e.id, clientAt, deleted: true, exam: e });
  }
  const prevResults = new Map(prev.results.map((r) => [r.id, r]));
  const nextResultIds = new Set<string>();
  for (const r of next.results) {
    nextResultIds.add(r.id);
    if (prevResults.get(r.id) !== r) out.push({ kind: 'result', id: r.id, clientAt, deleted: false, result: r });
  }
  for (const r of prev.results) {
    if (!nextResultIds.has(r.id)) out.push({ kind: 'result', id: r.id, clientAt, deleted: true, result: r });
  }
  const prevLists = new Map((prev.classLists ?? []).map((c) => [c.id, c]));
  const nextListIds = new Set<string>();
  for (const c of next.classLists ?? []) {
    nextListIds.add(c.id);
    if (prevLists.get(c.id) !== c) out.push({ kind: 'classList', id: c.id, clientAt, deleted: false, classList: c });
  }
  for (const c of prev.classLists ?? []) {
    if (!nextListIds.has(c.id)) out.push({ kind: 'classList', id: c.id, clientAt, deleted: true, classList: c });
  }
  return out;
}

/** Every exam and result as a change: for the first sync of an account. */
export function everything(data: SyncData, clientAt: number): OutboxEntry[] {
  return diffChanges({ exams: [], results: [], classLists: [] }, data, clientAt);
}

// ---------------------------------------------------------------------------
// Bringing changes down
// ---------------------------------------------------------------------------

/**
 * Applies rows from the server to the phone's lists. Items waiting in the
 * outbox keep the phone's version. Results of an exam that is gone are
 * dropped with it.
 */
export function mergePulled(
  local: SyncData,
  page: PullPage,
  outbox: OutboxEntry[]
): { exams: Exam[]; results: ExamResult[]; classLists: ClassList[]; changed: boolean } {
  const pending = new Set(outbox.map(keyOf));
  let changed = false;

  const exams = new Map(local.exams.map((e) => [e.id, e]));
  for (const row of page.exams) {
    if (pending.has(`exam:${row.id}`)) continue;
    if (row.deleted_at) {
      if (exams.delete(row.id)) changed = true;
    } else {
      exams.set(row.id, recordToExam(row));
      changed = true;
    }
  }

  const results = new Map(local.results.map((r) => [r.id, r]));
  for (const row of page.results) {
    if (pending.has(`result:${row.id}`)) continue;
    if (row.deleted_at) {
      if (results.delete(row.id)) changed = true;
    } else {
      results.set(row.id, recordToResult(row));
      changed = true;
    }
  }

  const localLists = local.classLists ?? [];
  const lists = new Map(localLists.map((c) => [c.id, c]));
  for (const row of page.classLists ?? []) {
    if (pending.has(`classList:${row.id}`)) continue;
    if (row.deleted_at) {
      if (lists.delete(row.id)) changed = true;
    } else {
      lists.set(row.id, recordToClassList(row));
      changed = true;
    }
  }

  for (const [id, r] of results) {
    if (!exams.has(r.examId) && !pending.has(`result:${id}`)) {
      results.delete(id);
      changed = true;
    }
  }

  if (!changed) return { exams: local.exams, results: local.results, classLists: localLists, changed };
  // Keep the phone's order; new items go at the end.
  const order = (ids: string[], map: Map<string, unknown>) => [
    ...ids.filter((id) => map.has(id)),
    ...[...map.keys()].filter((id) => !ids.includes(id)),
  ];
  return {
    exams: order(local.exams.map((e) => e.id), exams).map((id) => exams.get(id)!),
    results: order(local.results.map((r) => r.id), results).map((id) => results.get(id)!),
    classLists: order(localLists.map((c) => c.id), lists).map((id) => lists.get(id)!),
    changed,
  };
}

/** The newest server time in a page, the place to start the next pull. */
export function nextCursor(page: PullPage, prev: string | null): string | null {
  let best = prev;
  for (const row of [...page.exams, ...page.results, ...(page.classLists ?? [])]) {
    if (row.updated_at && (!best || row.updated_at > best)) best = row.updated_at;
  }
  return best;
}

/**
 * Two changes saved at almost the same moment can show up out of order, so
 * each pull reaches back a little before the last one. Applying a row twice
 * does no harm.
 */
export const PULL_OVERLAP_MS = 2 * 60 * 1000;

export function pullSince(cursor: string | null): string | null {
  if (!cursor) return null;
  const t = Date.parse(cursor);
  return Number.isFinite(t) ? new Date(t - PULL_OVERLAP_MS).toISOString() : null;
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

export type SyncStatus = 'idle' | 'syncing' | 'error';

export interface SyncSnapshot {
  status: SyncStatus;
  pending: number;
  lastSyncedAt: number | null;
}

interface SavedMeta {
  cursor: string | null;
  seeded: boolean;
  lastSyncedAt: number | null;
}

export class SyncEngine {
  private outbox: OutboxEntry[];
  private meta: SavedMeta;
  private running: Promise<void> | null = null;
  private again = false;
  private status: SyncStatus = 'idle';
  private listeners = new Set<(s: SyncSnapshot) => void>();

  constructor(
    private readonly remote: SyncRemote,
    private readonly store: SyncStore,
    /** Per account, e.g. `tsek.account.<id>`. */
    private readonly prefix: string,
    /** Reads and replaces the phone's lists. */
    private readonly data: {
      read: () => SyncData;
      replace: (next: Required<SyncData>) => void;
    },
    private readonly now: () => number = () => Date.now()
  ) {
    this.outbox = this.load<OutboxEntry[]>('outbox', []);
    this.meta = this.load<SavedMeta>('sync', { cursor: null, seeded: false, lastSyncedAt: null });
    if (!this.meta.seeded) {
      // First sync for this account on this phone: send everything it has.
      this.outbox = enqueue(this.outbox, everything(this.data.read(), this.now()));
      this.meta = { ...this.meta, seeded: true };
      this.save();
    }
  }

  snapshot(): SyncSnapshot {
    return { status: this.status, pending: this.outbox.length, lastSyncedAt: this.meta.lastSyncedAt };
  }

  subscribe(fn: (s: SyncSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Records a change made on this phone. */
  record(prev: SyncData, next: SyncData): void {
    const changes = diffChanges(prev, next, this.now());
    if (changes.length === 0) return;
    this.outbox = enqueue(this.outbox, changes);
    this.save();
    this.emit();
  }

  /** Sends what is waiting, then brings down other phones' changes. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.sync();
      }
    });
    return this.running;
  }

  private async run(): Promise<void> {
    this.setStatus('syncing');
    try {
      await this.push();
      await this.pull();
      this.meta = { ...this.meta, lastSyncedAt: this.now() };
      this.save();
      this.setStatus('idle');
    } catch {
      this.setStatus('error');
    }
  }

  private async push(): Promise<void> {
    const sending = this.outbox;
    if (sending.length === 0) return;
    const exams = sending
      .filter((e) => e.kind === 'exam' && e.exam)
      .map((e) => examToRecord(e.exam!, e.clientAt, e.deleted));
    const results = sending
      .filter((e) => e.kind === 'result' && e.result)
      .map((e) => resultToRecord(e.result!, e.clientAt, e.deleted));
    const lists = sending
      .filter((e) => e.kind === 'classList' && e.classList)
      .map((e) => classListToRecord(e.classList!, e.clientAt, e.deleted));
    if (exams.length) await this.remote.pushExams(exams);
    if (results.length) await this.remote.pushResults(results);
    if (lists.length && this.remote.pushClassLists) await this.remote.pushClassLists(lists);
    // Keep anything changed again while sending.
    const sent = new Map(sending.map((e) => [keyOf(e), e.clientAt]));
    this.outbox = this.outbox.filter((e) => sent.get(keyOf(e)) !== e.clientAt);
    this.save();
  }

  private async pull(): Promise<void> {
    const page = await this.remote.pull(pullSince(this.meta.cursor));
    const merged = mergePulled(this.data.read(), page, this.outbox);
    if (merged.changed) {
      this.data.replace({ exams: merged.exams, results: merged.results, classLists: merged.classLists });
    }
    this.meta = { ...this.meta, cursor: nextCursor(page, this.meta.cursor) };
    this.save();
  }

  private setStatus(s: SyncStatus) {
    this.status = s;
    this.emit();
  }

  private emit() {
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
  }

  private load<T>(name: string, fallback: T): T {
    try {
      const raw = this.store.get(`${this.prefix}.${name}.v1`);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private save() {
    try {
      this.store.set(`${this.prefix}.outbox.v1`, JSON.stringify(this.outbox));
      this.store.set(`${this.prefix}.sync.v1`, JSON.stringify(this.meta));
    } catch {
      // Storage full: the outbox stays in memory and is sent this session.
    }
  }
}
