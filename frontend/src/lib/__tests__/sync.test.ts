// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ClassList, Exam, ExamResult } from '../../core/types';
import {
  diffChanges,
  enqueue,
  mergePulled,
  pullSince,
  SyncEngine,
  type ClassListRecord,
  type ExamRecord,
  type ResultRecord,
  type SyncData,
  type SyncRemote,
} from '../sync';

const exam = (id: string, title = id, at = 1): Exam => ({
  id,
  title,
  subject: '',
  section: '',
  lenient: true,
  at,
  items: [{ type: 'mc', key: 'A', pts: 1, opts: 4, need: 1, q: '', rubric: '' }],
});

const result = (id: string, examId: string, name = id): ExamResult => ({
  id,
  examId,
  name,
  section: '',
  at: 1,
  rows: [{ ans: 'A', earned: 1 }],
  total: 1,
  max: 1,
});

/** A server with the database's rules: newest client_at wins, server time on every write. */
class FakeServer {
  exams = new Map<string, ExamRecord>();
  results = new Map<string, ResultRecord>();
  classLists = new Map<string, ClassListRecord>();
  clock = 0;
  offline = false;
  failResults = false;
  calls: string[] = [];

  private stamp() {
    this.clock += 1;
    return new Date(Date.UTC(2026, 11, 18, 0, 0, 0, 0) + this.clock * 1000).toISOString();
  }

  private write<T extends { id: string; client_at: number; updated_at?: string }>(table: Map<string, T>, rows: T[]) {
    for (const row of rows) {
      const old = table.get(row.id);
      if (old && row.client_at < old.client_at) continue;
      table.set(row.id, { ...row, updated_at: this.stamp() });
    }
  }

  remote(): SyncRemote {
    return {
      pushExams: async (rows) => {
        this.calls.push('exams');
        if (this.offline) throw new Error('offline');
        this.write(this.exams, rows);
      },
      pushResults: async (rows) => {
        this.calls.push('results');
        if (this.offline || this.failResults) throw new Error('offline');
        for (const r of rows) if (!this.exams.has(r.exam_id)) throw new Error('foreign key');
        this.write(this.results, rows);
      },
      pushClassLists: async (rows) => {
        this.calls.push('classLists');
        if (this.offline) throw new Error('offline');
        this.write(this.classLists, rows);
      },
      pull: async (since) => {
        this.calls.push('pull');
        if (this.offline) throw new Error('offline');
        const after = <T extends { updated_at?: string }>(rows: T[]) =>
          rows.filter((r) => !since || (r.updated_at ?? '') >= since);
        return {
          exams: after([...this.exams.values()]),
          results: after([...this.results.values()]),
          classLists: after([...this.classLists.values()]),
        };
      },
    };
  }
}

/** One phone: its lists, its storage and its engine. */
function phone(
  server: FakeServer,
  start: SyncData = { exams: [], results: [], classLists: [] },
  clockStart = 1_000
) {
  const storage = new Map<string, string>();
  let now = clockStart;
  const state: SyncData = { classLists: [], ...start };
  const make = () =>
    new SyncEngine(
      server.remote(),
      { get: (k) => storage.get(k) ?? null, set: (k, v) => void storage.set(k, v) },
      'tsek.account.t1',
      { read: () => state, replace: (next) => Object.assign(state, next) },
      () => (now += 10)
    );
  let engine = make();
  return {
    state,
    get engine() {
      return engine;
    },
    /** Closes and opens the app again: only what was saved survives. */
    reopen() {
      engine = make();
    },
    edit(next: Partial<SyncData>) {
      const prev = { ...state };
      Object.assign(state, next);
      engine.record(prev, { ...state });
    },
  };
}

describe('diffChanges', () => {
  it('finds new, changed and deleted items by object identity', () => {
    const a = exam('a');
    const b = exam('b');
    const r = result('r', 'a');
    const changes = diffChanges(
      { exams: [a, b], results: [r] },
      { exams: [a, { ...b, title: 'B2' }, exam('c')], results: [] },
      5
    );
    expect(changes.map((c) => `${c.kind}:${c.id}:${c.deleted ? 'del' : 'put'}`).sort()).toEqual([
      'exam:b:put',
      'exam:c:put',
      'result:r:del',
    ]);
  });
});

describe('enqueue', () => {
  it('keeps one entry per item: the latest change', () => {
    const one = enqueue([], [{ kind: 'exam', id: 'a', clientAt: 1, deleted: false, exam: exam('a', 'v1') }]);
    const two = enqueue(one, [{ kind: 'exam', id: 'a', clientAt: 2, deleted: false, exam: exam('a', 'v2') }]);
    expect(two).toHaveLength(1);
    expect(two[0].exam?.title).toBe('v2');
    const stale = enqueue(two, [{ kind: 'exam', id: 'a', clientAt: 1, deleted: true }]);
    expect(stale[0].deleted).toBe(false);
  });
});

describe('mergePulled', () => {
  const row = (id: string, title: string, extra: Partial<ExamRecord> = {}): ExamRecord => ({
    id,
    title,
    subject: '',
    section: '',
    lenient: true,
    has_questions: false,
    items: [],
    at: 1,
    client_at: 1,
    deleted_at: null,
    ...extra,
  });

  it('takes the server copy unless the phone has a change waiting', () => {
    const local = { exams: [exam('a', 'mine'), exam('b', 'mine')], results: [] };
    const outbox = [{ kind: 'exam' as const, id: 'a', clientAt: 9, deleted: false, exam: local.exams[0] }];
    const merged = mergePulled(local, { exams: [row('a', 'theirs'), row('b', 'theirs')], results: [] }, outbox);
    expect(merged.exams.map((e) => e.title)).toEqual(['mine', 'theirs']);
  });

  it('removes tombstoned exams and their results', () => {
    const local = { exams: [exam('a')], results: [result('r', 'a')] };
    const merged = mergePulled(local, { exams: [row('a', 'a', { deleted_at: '2026-12-18T00:00:00Z' })], results: [] }, []);
    expect(merged.exams).toEqual([]);
    expect(merged.results).toEqual([]);
  });

  it('reports no change when nothing came down', () => {
    const local = { exams: [exam('a')], results: [] };
    const merged = mergePulled(local, { exams: [], results: [] }, []);
    expect(merged.changed).toBe(false);
    expect(merged.exams).toBe(local.exams);
  });
});

describe('pullSince', () => {
  it('reaches back a little before the cursor', () => {
    expect(pullSince(null)).toBeNull();
    expect(pullSince('2026-12-18T00:10:00.000Z')).toBe('2026-12-18T00:08:00.000Z');
  });
});

describe('SyncEngine', () => {
  it('sends work that was on the phone before the first sync', async () => {
    const server = new FakeServer();
    const p = phone(server, { exams: [exam('a')], results: [result('r', 'a')] });
    expect(p.engine.snapshot().pending).toBe(2);
    await p.engine.sync();
    expect(server.exams.has('a')).toBe(true);
    expect(server.results.has('r')).toBe(true);
    expect(p.engine.snapshot()).toMatchObject({ status: 'idle', pending: 0 });
  });

  it('sends exams before results', async () => {
    const server = new FakeServer();
    const p = phone(server);
    p.edit({ exams: [exam('a')], results: [result('r', 'a')] });
    await p.engine.sync();
    expect(server.calls.slice(0, 2)).toEqual(['exams', 'results']);
  });

  it('keeps changes made offline across a restart and sends them later', async () => {
    const server = new FakeServer();
    server.offline = true;
    const p = phone(server);
    p.edit({ exams: [exam('a', 'made offline')] });
    await p.engine.sync();
    expect(p.engine.snapshot()).toMatchObject({ status: 'error', pending: 1 });

    p.reopen();
    expect(p.engine.snapshot().pending).toBe(1);
    server.offline = false;
    await p.engine.sync();
    expect(server.exams.get('a')?.title).toBe('made offline');
    expect(p.engine.snapshot().pending).toBe(0);
  });

  it('keeps results waiting when only the exams got through', async () => {
    const server = new FakeServer();
    server.failResults = true;
    const p = phone(server);
    p.edit({ exams: [exam('a')], results: [result('r', 'a')] });
    await p.engine.sync();
    expect(server.exams.has('a')).toBe(true);
    expect(p.engine.snapshot().pending).toBe(2);
    server.failResults = false;
    await p.engine.sync();
    expect(server.results.has('r')).toBe(true);
    expect(p.engine.snapshot().pending).toBe(0);
  });

  it('brings one phone’s work to another and passes deletes along', async () => {
    const server = new FakeServer();
    const school = phone(server);
    const home = phone(server);

    school.edit({ exams: [exam('a', 'Science')], results: [result('r1', 'a', 'Juan')] });
    await school.engine.sync();
    await home.engine.sync();
    expect(home.state.exams.map((e) => e.title)).toEqual(['Science']);
    expect(home.state.results.map((r) => r.name)).toEqual(['Juan']);

    home.edit({ exams: [], results: [] });
    await home.engine.sync();
    await school.engine.sync();
    expect(school.state.exams).toEqual([]);
    expect(school.state.results).toEqual([]);
    // Only a blank marker is left on the server.
    expect(server.results.get('r1')).toMatchObject({ name: '', rows: [] });
    expect(server.exams.get('a')).toMatchObject({ title: '', items: [] });
  });

  it('brings class lists to the other phone, and their deletes, without the names', async () => {
    const server = new FakeServer();
    const school = phone(server);
    const home = phone(server);
    const list: ClassList = { id: 'c1', section: '6 - Sampaguita', names: ['Santos, Ana'], at: 1 };

    school.edit({ classLists: [list] });
    await school.engine.sync();
    await home.engine.sync();
    expect(home.state.classLists).toEqual([list]);

    home.edit({ classLists: [] });
    await home.engine.sync();
    await school.engine.sync();
    expect(school.state.classLists).toEqual([]);
    expect(server.classLists.get('c1')).toMatchObject({ section: '', names: [] });
  });

  it('keeps the later of two edits made on different phones, whichever sends last', async () => {
    const server = new FakeServer();
    const early = phone(server, { exams: [exam('e', 'first')], results: [] }, 1_000);
    await early.engine.sync();
    const late = phone(server, { exams: [], results: [] }, 1_000_000);
    await late.engine.sync();

    early.edit({ exams: [{ ...early.state.exams[0], title: 'earlier edit' }] });
    late.edit({ exams: [{ ...late.state.exams[0], title: 'later edit' }] });
    await late.engine.sync();
    await early.engine.sync();

    expect(server.exams.get('e')?.title).toBe('later edit');
    expect(early.state.exams[0].title).toBe('later edit');
    expect(early.engine.snapshot().pending).toBe(0);
  });

  it('runs one sync at a time and catches up after', async () => {
    const server = new FakeServer();
    const p = phone(server);
    p.edit({ exams: [exam('a')] });
    const first = p.engine.sync();
    p.edit({ exams: [exam('a'), exam('b')] });
    void p.engine.sync();
    await first;
    // The second request runs once the first ends.
    await new Promise((r) => setTimeout(r, 0));
    await p.engine.sync();
    expect([...server.exams.keys()].sort()).toEqual(['a', 'b']);
    expect(p.engine.snapshot().pending).toBe(0);
  });
});
