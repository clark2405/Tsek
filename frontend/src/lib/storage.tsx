import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { SyncState } from '../components/Chip';
import { newId, removeItemAt, rescore } from '../core/scoring';
import { createSampleExam } from '../core/sample';
import type { ClassList, Exam, ExamResult } from '../core/types';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { SyncEngine, type SyncSnapshot } from './sync';
import { supabaseRemote } from './syncRemote';
import { isReadApiConfigured, postReadSheet } from './readApi';
import { applyWrittenAnswers, WrittenReads, type WrittenJob } from './writtenReads';

/** How long after an edit to wait before sending it, so a burst of edits goes together. */
const PUSH_DELAY_MS = 1500;
/** How often to look for other phones' changes while the app is open. */
const PULL_EVERY_MS = 2 * 60 * 1000;

const sumEarned = (rows: ExamResult['rows']) => rows.reduce((t, r) => t + (Number(r.earned) || 0), 0);

const browserStore = {
  get: (k: string) => window.localStorage.getItem(k),
  set: (k: string, v: string) => window.localStorage.setItem(k, v),
};

export const GUEST_LS_KEY = 'tsek.v1';
export const GUEST_CLASSES_KEY = 'tsek.classes.v1';

function readClassLists(key: string): ClassList[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || '[]') as unknown;
    return Array.isArray(parsed) ? (parsed as ClassList[]) : [];
  } catch {
    return [];
  }
}

function writeClassLists(key: string, lists: ClassList[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(lists));
  } catch {
    // Ignore storage quota errors
  }
}
export const GUEST_BACKUP_KEY = 'tsek.v1.backup';

interface StoredBundle {
  exams?: Exam[];
  results?: ExamResult[];
}

export interface ClaudeSampleService {
  (prompt: string, opts: { images: Blob[]; modelTier: string }): Promise<{ text: string }>;
  limits?: () => Promise<{ images?: boolean }> | { images?: boolean };
}

export interface ClaudeDownloadService {
  save: (opts: { filename: string; data: string }) => Promise<void>;
}

declare global {
  interface Window {
    claude?: {
      use?: (cap: string) => Promise<unknown>;
    };
  }
}

function readBundle(key: string): { exams: Exam[]; results: ExamResult[] } {
  if (typeof window === 'undefined') return { exams: [], results: [] };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { exams: [], results: [] };
    const parsed = JSON.parse(raw) as StoredBundle;
    return {
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
      results: Array.isArray(parsed.results) ? parsed.results : [],
    };
  } catch {
    return { exams: [], results: [] };
  }
}

function writeBundle(key: string, exams: Exam[], results: ExamResult[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ exams, results }));
  } catch {
    // Ignore storage quota errors
  }
}

interface StoreContextValue {
  exams: Exam[];
  results: ExamResult[];
  loaded: boolean;
  isOnline: boolean;
  syncState: SyncState;
  importableGuestData: { exams: Exam[]; results: ExamResult[] } | null;
  sampleService: ClaudeSampleService | null;
  downloadService: ClaudeDownloadService | null;
  getExam: (id?: string | null) => Exam | undefined;
  getExamResults: (examId: string) => ExamResult[];
  createExam: (defaults?: { section?: string }) => Exam;
  updateExam: (exam: Exam, shouldRescore?: boolean) => void;
  removeExamItem: (exam: Exam, index: number) => void;
  deleteExam: (examId: string) => void;
  saveResult: (result: ExamResult) => void;
  deleteResult: (resultId: string) => void;
  addSampleExam: () => { exam: Exam; results: ExamResult[] };
  importGuestWork: () => { importedExams: number; importedResults: number };
  /** Signed in, with Tsek's server set up: written answers can be read by Claude. */
  canReadWritten: boolean;
  writtenJobs: WrittenJob[];
  queueWritten: (job: Pick<WrittenJob, 'id' | 'resultId' | 'examId' | 'indexes' | 'body'>) => void;
  classLists: ClassList[];
  /** Saves the list for a section, replacing any list for the same section. */
  saveClassList: (section: string, names: string[]) => void;
  deleteClassList: (id: string) => void;
}

const StoreContext = createContext<StoreContextValue>({
  exams: [],
  results: [],
  loaded: false,
  isOnline: true,
  syncState: 'browser',
  importableGuestData: null,
  sampleService: null,
  downloadService: null,
  getExam: () => undefined,
  getExamResults: () => [],
  createExam: () => ({
    id: '',
    title: '',
    subject: '',
    section: '',
    lenient: true,
    at: 0,
    items: [],
  }),
  updateExam: () => {},
  removeExamItem: () => {},
  deleteExam: () => {},
  saveResult: () => {},
  deleteResult: () => {},
  addSampleExam: () => createSampleExam(),
  importGuestWork: () => ({ importedExams: 0, importedResults: 0 }),
  canReadWritten: false,
  writtenJobs: [],
  queueWritten: () => {},
  classLists: [],
  saveClassList: () => {},
  deleteClassList: () => {},
});

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof window === 'undefined' ? true : window.navigator.onLine !== false
  );
  const [importableGuestData, setImportableGuestData] = useState<{
    exams: Exam[];
    results: ExamResult[];
  } | null>(null);
  const [sampleService, setSampleService] = useState<ClaudeSampleService | null>(null);
  const [downloadService, setDownloadService] = useState<ClaudeDownloadService | null>(null);

  const [classLists, setClassLists] = useState<ClassList[]>([]);
  const classListsRef = React.useRef<ClassList[]>([]);
  const examsRef = React.useRef<Exam[]>([]);
  const resultsRef = React.useRef<ExamResult[]>([]);
  const engineRef = React.useRef<SyncEngine | null>(null);
  const pushTimer = React.useRef<number | undefined>(undefined);
  const [sync, setSync] = useState<SyncSnapshot | null>(null);
  const readsRef = React.useRef<WrittenReads | null>(null);
  const [writtenJobs, setWrittenJobs] = useState<WrittenJob[]>([]);
  const applyToSavedRef = React.useRef<(job: WrittenJob) => boolean>(() => false);

  const storageKey = useMemo(() => {
    if (status === 'authenticated' && user) {
      return `tsek.account.${user.id}.v1`;
    }
    return GUEST_LS_KEY;
  }, [status, user]);
  const classesKey =
    status === 'authenticated' && user ? `tsek.account.${user.id}.classes.v1` : GUEST_CLASSES_KEY;

  // Detect optional Claude artifact host capabilities (legacy compat)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.claude?.use) return;
    window.claude
      .use('sample')
      .then((s) => setSampleService(() => s as ClaudeSampleService))
      .catch(() => {});
    window.claude
      .use('downloads')
      .then((d) => setDownloadService(d as ClaudeDownloadService))
      .catch(() => {});
  }, []);

  // Track online / offline transitions
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load exams & results whenever auth state settles or switches
  useEffect(() => {
    if (status === 'loading') return;
    const data = readBundle(storageKey);
    examsRef.current = data.exams;
    resultsRef.current = data.results;
    setExams(data.exams);
    setResults(data.results);
    const lists = readClassLists(classesKey);
    classListsRef.current = lists;
    setClassLists(lists);

    if (status === 'authenticated' && user) {
      const guest = readBundle(GUEST_LS_KEY);
      const existingExamIds = new Set(data.exams.map((e) => e.id));
      const extraExams = guest.exams.filter((e) => !existingExamIds.has(e.id));
      if (extraExams.length > 0) {
        setImportableGuestData(guest);
      } else {
        setImportableGuestData(null);
      }
    } else {
      setImportableGuestData(null);
    }

    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, user, storageKey]);

  // Signed in with a real account: keep this phone's copy in step with the server.
  useEffect(() => {
    if (status !== 'authenticated' || !user || !supabase || typeof window === 'undefined') return;
    const key = storageKey;
    const listsKey = `tsek.account.${user.id}.classes.v1`;
    const engine = new SyncEngine(supabaseRemote(supabase, user.id), browserStore, `tsek.account.${user.id}`, {
      read: () => ({
        exams: examsRef.current,
        results: resultsRef.current,
        classLists: classListsRef.current,
      }),
      replace: (next) => {
        examsRef.current = next.exams;
        resultsRef.current = next.results;
        setExams(next.exams);
        setResults(next.results);
        writeBundle(key, next.exams, next.results);
        if (next.classLists !== classListsRef.current) {
          classListsRef.current = next.classLists;
          setClassLists(next.classLists);
          writeClassLists(listsKey, next.classLists);
        }
      },
    });
    engineRef.current = engine;
    setSync(engine.snapshot());
    const unsubscribe = engine.subscribe(setSync);

    const run = () => {
      if (window.navigator.onLine !== false) void engine.sync();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') run();
    }, PULL_EVERY_MS);

    return () => {
      unsubscribe();
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
      window.clearTimeout(pushTimer.current);
      engineRef.current = null;
      setSync(null);
    };
  }, [status, user, storageKey]);

  // Written answers waiting for Claude (needs an account and Tsek's server).
  const canReadWritten = status === 'authenticated' && !!user && isReadApiConfigured;
  useEffect(() => {
    if (!canReadWritten || !user || typeof window === 'undefined') return;
    const reads = new WrittenReads(
      (body) => postReadSheet(body),
      browserStore,
      `tsek.account.${user.id}.reads.v1`,
      (job) => applyToSavedRef.current(job)
    );
    readsRef.current = reads;
    setWrittenJobs(reads.list());
    const unsubscribe = reads.subscribe(() => setWrittenJobs(reads.list()));
    let wake: number | undefined;
    const run = () => {
      window.clearTimeout(wake);
      void reads.process().then(() => {
        const at = reads.nextWake();
        if (at) wake = window.setTimeout(run, Math.max(1000, at - Date.now()));
      });
    };
    // Answers that came in while the paper was saved before: put them in now.
    for (const j of reads.list()) {
      if (j.status === 'done' && !j.applied && applyToSavedRef.current(j)) reads.markApplied(j.id);
    }
    run();
    window.addEventListener('online', run);
    return () => {
      unsubscribe();
      window.removeEventListener('online', run);
      window.clearTimeout(wake);
      readsRef.current = null;
      setWrittenJobs([]);
    };
  }, [canReadWritten, user]);

  const persist = useCallback(
    (nextExams: Exam[], nextResults: ExamResult[]) => {
      const prev = { exams: examsRef.current, results: resultsRef.current };
      examsRef.current = nextExams;
      resultsRef.current = nextResults;
      if (status === 'loading') return;
      writeBundle(storageKey, nextExams, nextResults);
      const engine = engineRef.current;
      if (engine) {
        engine.record(prev, { exams: nextExams, results: nextResults });
        window.clearTimeout(pushTimer.current);
        pushTimer.current = window.setTimeout(() => {
          if (window.navigator.onLine !== false) void engine.sync();
        }, PUSH_DELAY_MS);
      }
    },
    [status, storageKey]
  );

  const persistLists = useCallback(
    (next: ClassList[]) => {
      const prevLists = classListsRef.current;
      classListsRef.current = next;
      setClassLists(next);
      if (status === 'loading') return;
      writeClassLists(classesKey, next);
      const engine = engineRef.current;
      if (engine) {
        const base = { exams: examsRef.current, results: resultsRef.current };
        engine.record({ ...base, classLists: prevLists }, { ...base, classLists: next });
        window.clearTimeout(pushTimer.current);
        pushTimer.current = window.setTimeout(() => {
          if (window.navigator.onLine !== false) void engine.sync();
        }, PUSH_DELAY_MS);
      }
    },
    [status, classesKey]
  );

  const saveClassList = useCallback(
    (section: string, names: string[]) => {
      const key = section.trim().toLowerCase();
      const prev = classListsRef.current.find((c) => c.section.trim().toLowerCase() === key);
      const list: ClassList = { id: prev?.id || newId('c'), section: section.trim(), names, at: Date.now() };
      persistLists(
        prev ? classListsRef.current.map((c) => (c.id === prev.id ? list : c)) : [...classListsRef.current, list]
      );
    },
    [persistLists]
  );

  const deleteClassList = useCallback(
    (id: string) => persistLists(classListsRef.current.filter((c) => c.id !== id)),
    [persistLists]
  );

  const getExam = useCallback(
    (id?: string | null) => exams.find((e) => e.id === id),
    [exams]
  );

  const getExamResults = useCallback(
    (examId: string) => results.filter((r) => r.examId === examId),
    [results]
  );

  const createExam = useCallback(
    (defaults?: { section?: string }): Exam => {
      const ex: Exam = {
        id: newId('e'),
        title: '',
        subject: '',
        section: defaults?.section || '',
        lenient: true,
        at: Date.now(),
        items: [],
      };
      const nextExams = [...examsRef.current, ex];
      setExams(nextExams);
      persist(nextExams, resultsRef.current);
      return ex;
    },
    [persist]
  );

  const updateExam = useCallback(
    (updatedExam: Exam, shouldRescore = false) => {
      const stamped = { ...updatedExam, at: Date.now() };
      const nextExams = examsRef.current.map((e) => (e.id === stamped.id ? stamped : e));
      let nextResults = resultsRef.current;
      if (shouldRescore) {
        nextResults = rescore(stamped, resultsRef.current).results;
        setResults(nextResults);
      }
      setExams(nextExams);
      persist(nextExams, nextResults);
    },
    [persist]
  );

  const removeExamItem = useCallback(
    (exam: Exam, index: number) => {
      const next = removeItemAt({ ...exam, at: Date.now() }, resultsRef.current, index);
      const nextExams = examsRef.current.map((e) => (e.id === next.exam.id ? next.exam : e));
      setExams(nextExams);
      setResults(next.results);
      persist(nextExams, next.results);
    },
    [persist]
  );

  const deleteExam = useCallback(
    (examId: string) => {
      const nextExams = examsRef.current.filter((e) => e.id !== examId);
      const nextResults = resultsRef.current.filter((r) => r.examId !== examId);
      setExams(nextExams);
      setResults(nextResults);
      persist(nextExams, nextResults);
    },
    [persist]
  );

  const saveResult = useCallback(
    (incoming: ExamResult) => {
      // Written answers that arrived before this save fill any rows still blank.
      let result = incoming;
      const exam = examsRef.current.find((e) => e.id === incoming.examId);
      const reads = readsRef.current;
      if (exam && reads) {
        for (const j of reads.forResult(incoming.id)) {
          if (j.status !== 'done' || !j.reply) continue;
          const applied = applyWrittenAnswers(exam, result.rows, j.reply, j.indexes);
          if (applied.changed) result = { ...result, rows: applied.rows, total: sumEarned(applied.rows) };
          reads.markApplied(j.id);
        }
      }
      const prev = resultsRef.current;
      const idx = prev.findIndex((r) => r.id === result.id);
      const nextResults = idx >= 0 ? prev.map((r, i) => (i === idx ? result : r)) : [...prev, result];
      setResults(nextResults);
      persist(examsRef.current, nextResults);
    },
    [persist]
  );

  const deleteResult = useCallback(
    (resultId: string) => {
      for (const j of readsRef.current?.forResult(resultId) ?? []) readsRef.current?.markApplied(j.id);
      const nextResults = resultsRef.current.filter((r) => r.id !== resultId);
      setResults(nextResults);
      persist(examsRef.current, nextResults);
    },
    [persist]
  );

  const addSampleExam = useCallback(() => {
    const sample = createSampleExam();
    const nextExams = [...examsRef.current, sample.exam];
    const nextResults = [...resultsRef.current, ...sample.results];
    setExams(nextExams);
    setResults(nextResults);
    persist(nextExams, nextResults);
    return sample;
  }, [persist]);

  const importGuestWork = useCallback(() => {
    if (!importableGuestData) return { importedExams: 0, importedResults: 0 };
    const existingExamIds = new Set(examsRef.current.map((e) => e.id));
    const existingResIds = new Set(resultsRef.current.map((r) => r.id));
    const newExams = importableGuestData.exams.filter((e) => !existingExamIds.has(e.id));
    const newResults = importableGuestData.results.filter((r) => !existingResIds.has(r.id));
    const nextExams = [...examsRef.current, ...newExams];
    const nextResults = [...resultsRef.current, ...newResults];
    setExams(nextExams);
    setResults(nextResults);
    persist(nextExams, nextResults);

    const guestLists = readClassLists(GUEST_CLASSES_KEY);
    const haveSections = new Set(classListsRef.current.map((c) => c.section.trim().toLowerCase()));
    const newLists = guestLists.filter((c) => !haveSections.has(c.section.trim().toLowerCase()));
    if (newLists.length) persistLists([...classListsRef.current, ...newLists]);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          GUEST_BACKUP_KEY,
          JSON.stringify({ ...importableGuestData, classLists: guestLists })
        );
        window.localStorage.removeItem(GUEST_LS_KEY);
        window.localStorage.removeItem(GUEST_CLASSES_KEY);
      } catch {
        // Ignore storage errors
      }
    }
    setImportableGuestData(null);
    return { importedExams: newExams.length, importedResults: newResults.length };
  }, [importableGuestData, persist, persistLists]);

  applyToSavedRef.current = (job: WrittenJob) => {
    const saved = resultsRef.current.find((r) => r.id === job.resultId);
    const exam = examsRef.current.find((e) => e.id === job.examId);
    if (!saved || !exam || !job.reply) return false;
    const applied = applyWrittenAnswers(exam, saved.rows, job.reply, job.indexes);
    if (applied.changed) {
      const updated = { ...saved, rows: applied.rows, total: sumEarned(applied.rows) };
      const nextResults = resultsRef.current.map((r) => (r.id === saved.id ? updated : r));
      setResults(nextResults);
      persist(examsRef.current, nextResults);
    }
    return true;
  };

  const queueWritten = useCallback((job: Pick<WrittenJob, 'id' | 'resultId' | 'examId' | 'indexes' | 'body'>) => {
    const reads = readsRef.current;
    if (!reads) return;
    reads.add(job);
    void reads.process();
  }, []);

  const syncState: SyncState = (() => {
    if (status !== 'authenticated') return 'browser';
    // Preview sign-in (no Supabase): the work stays on this device.
    if (!sync) return 'account-local';
    if (!isOnline) return 'offline';
    if (sync.status === 'syncing') return 'syncing';
    if (sync.status === 'error' || sync.pending > 0) return 'pending';
    return 'synced';
  })();

  return (
    <StoreContext.Provider
      value={{
        exams,
        results,
        loaded,
        isOnline,
        syncState,
        importableGuestData,
        sampleService,
        downloadService,
        getExam,
        getExamResults,
        createExam,
        updateExam,
        removeExamItem,
        deleteExam,
        saveResult,
        deleteResult,
        addSampleExam,
        importGuestWork,
        canReadWritten,
        writtenJobs,
        queueWritten,
        classLists,
        saveClassList,
        deleteClassList,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  return useContext(StoreContext);
}
