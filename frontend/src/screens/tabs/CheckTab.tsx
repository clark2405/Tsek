import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Fab } from '../../components/Fab';
import { Art, Icon } from '../../components/Icon';
import { PenRing } from '../../components/PenMarks';
import { Reveal } from '../../components/Reveal';
import { StackCamera } from '../../components/StackCamera';
import { triggerConfetti, useToast } from '../../components/Toast';
import {
  acceptIntoKey,
  auto,
  buildSheetPrompt,
  enumKeys,
  examMax,
  FLAG_LABELS,
  itemMax,
  makeReview,
  mergeScanPage,
  newId,
  parseSheetJSON,
  reviewFromScan,
  wantsPage,
} from '../../core/scoring';
import { listFor, matchName } from '../../core/roster';
import { fmt, mpsTone, pct } from '../../core/stats';
import type { Exam, ExamItem, ExamResult, ResultRow, ReviewDraft } from '../../core/types';
import { prepPhoto } from '../../lib/photo';
import { scanSheetPhoto, SCAN_ERRORS } from '../../lib/sheetScan';
import { boxesBody, photoBody, postReadSheet, ReadApiError } from '../../lib/readApi';
import { useStore } from '../../lib/storage';
import { applyWrittenAnswers, type WrittenJob } from '../../lib/writtenReads';

const WRITTEN_TYPES = new Set(['id', 'enum', 'essay']);

/** Item indexes with a cut-out written box worth sending to Claude. */
function writtenIndexes(exam: Exam, crops?: { items: Record<number, string> }): number[] {
  return Object.keys(crops?.items || {})
    .map(Number)
    .filter((i) => WRITTEN_TYPES.has(exam.items[i]?.type ?? ''))
    .sort((a, b) => a - b);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Couldn’t read the photo'));
    r.readAsDataURL(blob);
  });
}

/** One line on how the written answers of this paper are coming along. */
function writtenNote(jobs: WrittenJob[]): { text: string; tone: '' | 'warn' | 'mint' } | null {
  if (!jobs.length) return null;
  if (jobs.some((j) => j.status === 'reading')) return { text: 'Claude is reading the written answers…', tone: '' };
  const waiting = jobs.find((j) => j.status === 'waiting');
  if (waiting) {
    return {
      text: waiting.message || 'Written answers will be read when you’re online. You can save now.',
      tone: 'warn',
    };
  }
  const failed = jobs.find((j) => j.status === 'failed');
  if (failed) return { text: `${failed.message || 'Couldn’t read the written answers.'} Type them from the pictures.`, tone: 'warn' };
  return { text: 'Written answers read by Claude. Check them against the pictures.', tone: 'mint' };
}

export interface PhotoQueueItem {
  id: string;
  examId: string;
  file: File;
  url: string;
  status: 'wait' | 'read' | 'ready' | 'err' | 'saved';
  err?: string;
  /** False when reading the same photo again can't help (it isn't a readable sheet). */
  retry?: boolean;
  review?: ReviewDraft;
}

function keyText(it: ExamItem): string {
  if (it.type === 'enum') return enumKeys(it).join(', ');
  if (it.type === 'essay') return it.rubric || 'No rubric';
  if (it.type === 'tf') return ({ T: 'True', F: 'False' } as Record<string, string>)[it.key] || '—';
  return it.key || '—';
}

export function CheckTab({
  exam,
  isWideSplit,
  initialEditResult,
  onClearInitialEdit,
  onGoToKey,
  onGoToResults,
}: {
  exam: Exam;
  isWideSplit: boolean;
  initialEditResult: ExamResult | null;
  onClearInitialEdit: () => void;
  onGoToKey: () => void;
  onGoToResults: () => void;
}) {
  const {
    sampleService,
    saveResult,
    deleteResult,
    canReadWritten,
    writtenJobs,
    queueWritten,
    updateExam,
    getExamResults,
    classLists,
  } = useStore();
  const { showToast } = useToast();

  const [queue, setQueue] = useState<PhotoQueueItem[]>([]);
  const [review, setReview] = useState<ReviewDraft | null>(null);
  const [displayTotal, setDisplayTotal] = useState<number>(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [onlyUnsure, setOnlyUnsure] = useState(false);

  const camInputRef = useRef<HTMLInputElement>(null);
  const pickInputRef = useRef<HTMLInputElement>(null);
  const [stackOpen, setStackOpen] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const focusNameOnOpenRef = useRef(false);
  const pumpingRef = useRef(false);
  const queueRef = useRef<PhotoQueueItem[]>([]);
  const lastRevObjRef = useRef<ReviewDraft | null>(null);
  const confirmTimerRef = useRef<number | undefined>(undefined);

  queueRef.current = queue;

  // Load saved paper when tapped from Results tab
  useEffect(() => {
    if (!initialEditResult || initialEditResult.examId !== exam.id) return;
    const draft: ReviewDraft = {
      rid: initialEditResult.id,
      at: initialEditResult.at,
      examId: initialEditResult.examId,
      name: initialEditResult.name,
      section: initialEditResult.section,
      url: '',
      rows: exam.items.map((_, i) => ({
        ...(initialEditResult.rows[i] || { ans: '', earned: 0 }),
      })),
    };
    setReview(draft);
    onClearInitialEdit();
  }, [initialEditResult, exam.id, exam.items, onClearInitialEdit]);

  // Each paper opens with every item showing.
  const reviewKey = review ? review.qid || review.rid || review.resultId || '' : null;
  useEffect(() => setOnlyUnsure(false), [reviewKey]);

  // Clear review if switching exams
  useEffect(() => {
    if (review && review.examId !== exam.id) {
      setReview(null);
    }
  }, [exam.id, review]);

  const currentTotal = review
    ? review.rows.reduce((sum, r) => sum + (Number(r.earned) || 0), 0)
    : 0;

  // Count-up animation when opening a different review
  useEffect(() => {
    if (!review) return;
    if (lastRevObjRef.current === review) {
      setDisplayTotal(currentTotal);
      return;
    }
    lastRevObjRef.current = review;
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayTotal(currentTotal);
      return;
    }

    let frame = 0;
    const target = currentTotal;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 680);
      const v = target * (1 - Math.pow(1 - k, 4));
      setDisplayTotal(Math.round(v * 2) / 2);
      if (k < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [review, currentTotal]);

  /** Sends the written boxes of a scanned sheet to be read, now or when there is signal. */
  const queueBoxes = useCallback(
    (resultId: string, page: number, crops: ReviewDraft['crops'], askName: boolean) => {
      if (!canReadWritten || !crops) return;
      const indexes = writtenIndexes(exam, crops);
      if (!indexes.length && !(askName && crops.name)) return;
      queueWritten({
        id: `${resultId}:${page}`,
        resultId,
        examId: exam.id,
        indexes,
        body: boxesBody(exam, crops, indexes, askName),
      });
    },
    [canReadWritten, exam, queueWritten]
  );

  /** A paper that is not a Tsek sheet, read whole by Claude on Tsek's server. */
  const readPaperOnServer = useCallback(
    async (item: PhotoQueueItem): Promise<ReviewDraft> => {
      const page = await blobToDataUrl(await prepPhoto(item.file));
      try {
        const reply = await postReadSheet(photoBody(exam, [page]));
        return { ...makeReview(exam, reply, item), source: 'claude' };
      } catch (err) {
        if (err instanceof ReadApiError) {
          throw Object.assign(new Error(err.message), { code: err.canRetry ? 'later' : 'sheet' });
        }
        throw err;
      }
    },
    [exam]
  );

  const readWithClaude = useCallback(
    async (item: PhotoQueueItem): Promise<ReviewDraft> => {
      if (!sampleService) throw new Error('No reader');
      const blob = await prepPhoto(item.file);
      const lim = await Promise.resolve(sampleService.limits?.()).catch(() => null);
      if (lim && lim.images === false) {
        throw new Error('Photos can’t be sent to Claude here');
      }
      const resp = await sampleService(buildSheetPrompt(exam), {
        images: [blob],
        modelTier: 'default',
      });
      return { ...makeReview(exam, parseSheetJSON(resp.text), item), source: 'claude' };
    },
    [exam, sampleService]
  );

  const pumpQueue = useCallback(async () => {
    if (pumpingRef.current) return;
    pumpingRef.current = true;
    try {
      for (;;) {
        const nextItem = queueRef.current.find((x) => x.status === 'wait');
        if (!nextItem) break;
        setQueue((prev) =>
          prev.map((x) => (x.id === nextItem.id ? { ...x, status: 'read' } : x))
        );
        try {
          // A Tsek sheet is read right here on the device. Anything else goes to
          // Claude when this host offers it.
          const scan = await scanSheetPhoto(nextItem.file, exam);
          let parsedReview: ReviewDraft;
          if (scan.ok) {
            const host = queueRef.current.find(
              (x) =>
                x.id !== nextItem.id &&
                x.status === 'ready' &&
                x.review &&
                wantsPage(x.review, exam.id, scan)
            );
            if (host?.review) {
              // Another page of a sheet that's already open: add it to that paper.
              const hostId = host.id;
              setQueue((prev) =>
                prev.map((x) => {
                  if (x.id === hostId && x.review) {
                    return { ...x, review: mergeScanPage(exam, x.review, scan) };
                  }
                  if (x.id === nextItem.id) return { ...x, status: 'saved' };
                  return x;
                })
              );
              setReview((curr) =>
                curr && curr.qid === hostId ? mergeScanPage(exam, curr, scan) : curr
              );
              if (host.review.resultId) queueBoxes(host.review.resultId, scan.page, scan.crops, false);
              URL.revokeObjectURL(nextItem.url);
              showToast(`Page ${scan.page + 1} added to ${host.review.name || 'the paper'}`);
              continue;
            }
            parsedReview = reviewFromScan(exam, scan, nextItem);
            if (canReadWritten) {
              parsedReview.resultId = newId('r');
              queueBoxes(parsedReview.resultId, scan.page, scan.crops, !parsedReview.name);
            }
          } else if (
            !sampleService &&
            canReadWritten &&
            (scan.reason === 'no-corners' || scan.reason === 'no-code')
          ) {
            // Not a Tsek sheet: Claude reads the whole paper.
            parsedReview = await readPaperOnServer(nextItem);
          } else if (
            sampleService &&
            (scan.reason === 'no-corners' || scan.reason === 'no-code')
          ) {
            parsedReview = await readWithClaude(nextItem);
          } else {
            throw Object.assign(new Error(SCAN_ERRORS[scan.reason]), { code: 'sheet' });
          }
          setQueue((prev) =>
            prev.map((x) =>
              x.id === nextItem.id ? { ...x, status: 'ready', review: parsedReview } : x
            )
          );
          setReview((curr) => curr || parsedReview);
        } catch (err: unknown) {
          const e = err as { code?: string; message?: string };
          const msg =
            e?.code === 'later'
              ? e.message || 'Couldn’t reach Tsek’s server. Retry when online.'
              : e?.code === 'rate_limited'
              ? 'Claude is busy. Wait a minute, then retry.'
              : e?.code === 'not_granted'
                ? 'Claude access was not allowed'
                : e?.message || 'Couldn’t read it';
          setQueue((prev) =>
            prev.map((x) => {
              if (x.id === nextItem.id) {
                return { ...x, status: 'err', err: msg, retry: e?.code !== 'sheet' };
              }
              if (e?.code === 'rate_limited' && x.status === 'wait') {
                return { ...x, status: 'err', err: 'Waiting. Press Retry.' };
              }
              return x;
            })
          );
        }
      }
    } finally {
      pumpingRef.current = false;
    }
  }, [exam, sampleService, readWithClaude, showToast, canReadWritten, queueBoxes, readPaperOnServer]);

  // Written answers that came in while this paper is open: fill the rows still blank.
  const appliedJobsRef = useRef(new Set<string>());
  const reviewJobs = review?.resultId ? writtenJobs.filter((j) => j.resultId === review.resultId) : [];
  useEffect(() => {
    if (!review?.resultId) return;
    let next = review;
    for (const j of writtenJobs) {
      if (j.resultId !== review.resultId || j.status !== 'done' || !j.reply) continue;
      if (appliedJobsRef.current.has(j.id)) continue;
      appliedJobsRef.current.add(j.id);
      const applied = applyWrittenAnswers(exam, next.rows, j.reply, j.indexes);
      const name = !next.name.trim() && j.reply.name ? j.reply.name : next.name;
      const section = !next.section.trim() && j.reply.section ? j.reply.section : next.section;
      if (applied.changed || name !== next.name || section !== next.section) {
        next = { ...next, rows: applied.rows, name, section };
      }
    }
    if (next !== review) {
      setReview(next);
      setQueue((prev) => prev.map((x) => (x.id === next.qid ? { ...x, review: next } : x)));
    }
  }, [writtenJobs, review, exam]);

  const addFiles = useCallback(
    (files: FileList | File[] | null) => {
      if (!files?.length) return;
      const incoming: PhotoQueueItem[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        incoming.push({
          id: newId('q'),
          examId: exam.id,
          file: f,
          url: URL.createObjectURL(f),
          status: 'wait',
        });
      }
      if (!incoming.length) return;
      setQueue((prev) => [...prev, ...incoming]);
      window.setTimeout(() => pumpQueue(), 0);
    },
    [exam.id, pumpQueue]
  );

  // Drop photos anywhere on the page
  useEffect(() => {
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer?.files) addFiles(e.dataTransfer.files);
    };
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [addFiles]);

  // Focus the name when a typed paper opens (kept above the early return below).
  useEffect(() => {
    if (!review || !focusNameOnOpenRef.current) return;
    focusNameOnOpenRef.current = false;
    nameInputRef.current?.focus({ preventScroll: true });
    reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [review]);

  if (!exam.items.length) {
    return (
      <Reveal index={3} className="empty">
        <Art name="papers" />
        <p className="soft">Make the answer key first. Then Tsek knows what’s right.</p>
        <Button variant="ghost" onClick={onGoToKey}>
          Go to the key
        </Button>
      </Reveal>
    );
  }

  const examQueue = queue.filter((x) => x.examId === exam.id && x.status !== 'saved');
  const mx = examMax(exam);

  const openManualReview = () => {
    const draft = makeReview(exam, {}, null);
    focusNameOnOpenRef.current = true;
    setReview(draft);
  };

  const closeOrAdvanceReview = (qid?: string) => {
    if (qid) {
      const target = queue.find((x) => x.id === qid);
      if (target) URL.revokeObjectURL(target.url);
    }
    const nextReady = queue.find(
      (x) => x.examId === exam.id && x.id !== qid && x.status === 'ready' && x.review
    );
    setQueue((prev) => prev.map((x) => (x.id === qid ? { ...x, status: 'saved' } : x)));
    setReview(nextReady?.review || null);
  };

  const updateRow = (index: number, patch: Partial<ResultRow>) => {
    if (!review) return;
    const nextRows = review.rows.map((r, i) => (i === index ? { ...r, ...patch } : r));
    setReview({ ...review, rows: nextRows });
  };

  const flipMark = (index: number) => {
    if (!review) return;
    const it = exam.items[index];
    const r = review.rows[index];
    updateRow(index, {
      earned: r.earned > 0 ? 0 : itemMax(it),
      over: true,
      flag: '',
    });
  };

  /** Count this paper's close answer. */
  const countNear = (index: number) => {
    if (!review) return;
    const it = exam.items[index];
    const r = review.rows[index];
    const s = auto(it, r.ans, true, r, { acceptNear: true });
    updateRow(index, { earned: s.earned, over: true, flag: '' });
  };

  /** Add this close answer to the key, so it counts on every paper. */
  const acceptForEveryone = (index: number) => {
    if (!review) return;
    const it = exam.items[index];
    const r = review.rows[index];
    const key = acceptIntoKey(it, r.ans);
    if (key === it.key) return countNear(index);
    const nextItem = { ...it, key };
    const saved = getExamResults(exam.id).length;
    updateExam(
      { ...exam, items: exam.items.map((x, j) => (j === index ? nextItem : x)) },
      saved > 0
    );
    const s = auto(nextItem, r.ans, exam.lenient, r);
    updateRow(index, { earned: s.earned, flag: s.flag, over: false });
    showToast(
      saved
        ? `Added to the key for item ${index + 1}. ${saved} saved paper${saved > 1 ? 's' : ''} re-marked.`
        : `Added to the key for item ${index + 1}.`
    );
  };

  const editStudentAnswer = (index: number, ans: string) => {
    if (!review) return;
    const it = exam.items[index];
    const prevRow = review.rows[index];
    if (!prevRow.over || it.type !== 'essay') {
      const s = auto(it, ans, exam.lenient, prevRow);
      updateRow(index, { ans, earned: s.earned, flag: s.flag, over: false });
    } else {
      updateRow(index, { ans });
    }
  };

  const editPointsEarned = (index: number, raw: string) => {
    if (!review) return;
    const it = exam.items[index];
    const prevRow = review.rows[index];
    const earned = Math.max(0, Math.min(itemMax(it), Number(raw) || 0));
    updateRow(index, {
      earned,
      over: true,
      flag: prevRow.flag === 'ai' ? '' : prevRow.flag,
    });
  };

  const roster = review ? listFor(classLists, review.section || exam.section) : undefined;
  const nameMatch = roster && review ? matchName(review.name, roster.names) : null;

  const handleSaveReview = () => {
    if (!review) return;
    const res: ExamResult = {
      id: review.rid || review.resultId || newId('r'),
      examId: exam.id,
      name: review.name.trim() || 'Unnamed student',
      section: (review.section || '').trim(),
      at: review.at || Date.now(),
      rows: review.rows.map((r) => ({
        ans: r.ans,
        earned: Number(r.earned) || 0,
        over: !!r.over,
        flag: r.flag || '',
        ai: r.ai ?? null,
        reason: r.reason || '',
      })),
      total: currentTotal,
      max: mx,
    };
    saveResult(res);
    if (res.total >= mx && mx > 0) {
      triggerConfetti();
      showToast(`Perfect score for ${res.name}! 🎉`);
    } else {
      showToast(`Saved ${res.name} · ${fmt(res.total)} / ${fmt(mx)}`);
    }
    if (review.rid) {
      setReview(null);
      onGoToResults();
      return;
    }
    closeOrAdvanceReview(review.qid);
  };

  const handleDeleteSavedResult = () => {
    if (!review?.rid) return;
    if (confirmDelete) {
      window.clearTimeout(confirmTimerRef.current);
      deleteResult(review.rid);
      setReview(null);
      setConfirmDelete(false);
      showToast('Paper deleted');
      onGoToResults();
    } else {
      setConfirmDelete(true);
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => setConfirmDelete(false), 3500);
    }
  };

  const statusLabels: Record<PhotoQueueItem['status'], string> = {
    wait: 'In line…',
    read: 'Reading…',
    ready: 'Ready',
    err: '',
    saved: '',
  };

  const twoPaneReview = isWideSplit && Boolean(review?.url);

  return (
    <>
      <input
        ref={camInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={pickInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {!review && (
        <Reveal index={3} className="empty">
          <div className="miniPhoto framing" aria-hidden="true">
            <span className="paper" />
            <span className="corner tl" />
            <span className="corner tr" />
            <span className="corner bl" />
            <span className="corner br" />
          </div>
          <p className="h3">Snap each Tsek sheet</p>
          <p className="soft">
            Print answer sheets from the Key tab. Snap each paper flat, with all 4 black corners
            in view. Tsek reads the shaded bubbles right on this device, even offline
            {sampleService || canReadWritten ? ', and Claude reads written answers and other paper' : ''}. Nothing
            saves until you say so.
          </p>
          <div className="adds" style={{ justifyContent: 'center' }}>
            <Button variant="pill" onClick={() => setStackOpen(true)}>
              <Icon name="camera" size={18} />
              Stack mode
            </Button>
            <Button variant="pill" onClick={() => pickInputRef.current?.click()}>
              <Icon name="image" size={18} />
              Choose photos
            </Button>
            <Button variant="pill" onClick={openManualReview}>
              <Icon name="keyboard" size={18} />
              Type answers
            </Button>
          </div>
        </Reveal>
      )}

      {examQueue.length > 0 && (
        <div>
          <div className="label">
            <span className="over">Photos · {examQueue.length}</span>
            <span className="adds">
              {examQueue.some((x) => x.status === 'err' && x.retry !== false) && (
                <Button
                  variant="pill"
                  onClick={() => {
                    setQueue((prev) =>
                      prev.map((x) =>
                        x.examId === exam.id && x.status === 'err' && x.retry !== false
                          ? { ...x, status: 'wait' }
                          : x
                      )
                    );
                    window.setTimeout(() => pumpQueue(), 0);
                  }}
                >
                  Retry
                </Button>
              )}
              {examQueue.some((x) => x.status === 'err' && x.retry === false) && (
                <Button
                  variant="pill"
                  onClick={() => {
                    setQueue((prev) =>
                      prev.map((x) => {
                        if (x.examId === exam.id && x.status === 'err' && x.retry === false) {
                          URL.revokeObjectURL(x.url);
                          return { ...x, status: 'saved' };
                        }
                        return x;
                      })
                    );
                  }}
                >
                  Clear unreadable
                </Button>
              )}
            </span>
          </div>
          <div className="queue">
            {examQueue.map((x) => (
              <button
                key={x.id}
                type="button"
                className={`qi press${review?.qid === x.id ? ' on' : ''}`}
                onClick={() => {
                  if (x.status === 'ready' && x.review) setReview(x.review);
                }}
              >
                <span className="ph">
                  <img src={x.url} alt="" />
                </span>
                <span className="small" style={{ color: 'var(--ink)' }}>
                  {x.review ? x.review.name || 'No name' : 'Photo'}
                </span>
                <Chip
                  tone={x.status === 'ready' ? 'mint' : x.status === 'err' ? 'warn' : ''}
                >
                  {x.status === 'err' ? x.err : statusLabels[x.status]}
                </Chip>
              </button>
            ))}
          </div>
        </div>
      )}

      {review && (
        <div ref={reviewRef} className={`sheet rv${twoPaneReview ? ' two' : ''}`}>
          {twoPaneReview && (
            <figure className="pfig">
              <img src={review.url} alt="Photo of the student's answer sheet" />
              <figcaption className="small">The photo Claude read</figcaption>
            </figure>
          )}
          <div className="sbody">
            <div className="who">
              <Avatar name={review.name || '?'} />
              <label className="field" style={{ flex: 1 }}>
                <span className="fieldLabel">{review.rid ? 'Saved paper' : 'Student'}</span>
                <input
                  ref={nameInputRef}
                  className="in"
                  list={roster ? 'tsek-roster' : undefined}
                  value={review.name}
                  placeholder="Student name"
                  onChange={(e) => setReview({ ...review, name: e.target.value })}
                />
              </label>
            </div>
            {roster && (
              <datalist id="tsek-roster">
                {roster.names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            )}
            {roster && review.name.trim() && !nameMatch?.exact && (
              <p className="small" role="status">
                {nameMatch ? (
                  <>
                    On the class list as <b>{nameMatch.name}</b>{' '}
                    <button
                      type="button"
                      className="okBtn press"
                      onClick={() => setReview({ ...review, name: nameMatch.name })}
                    >
                      Use this name
                    </button>
                  </>
                ) : (
                  <>Not on the class list for {roster.section}. Check the spelling.</>
                )}
              </p>
            )}
            {review.crops?.name && !review.name && (
              <img
                className="crop"
                src={review.crops.name}
                alt="The name written on the sheet"
              />
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'end',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div className="total">
                <PenRing />
                <span className="visually-hidden">Score: </span>
                <span className="hand">
                  <span className="numeral">{fmt(displayTotal)}</span>
                  <span className="of">/{fmt(mx)}</span>
                </span>
              </div>
              <Chip tone={mpsTone(mx ? (currentTotal / mx) * 100 : 0)}>
                {pct(currentTotal, mx)}
              </Chip>
            </div>

            {review.url && !twoPaneReview && (
              <details className="photo">
                <summary>
                  <Icon name="image" size={18} />
                  See the photo
                </summary>
                <img src={review.url} alt="Photo of the student's answer sheet" />
              </details>
            )}

            {review.pageCount && review.pageCount > 1 && (review.pages?.length || 0) < review.pageCount && (
              <p className="small pageNote">
                <Chip tone="warn">
                  Page {(review.pages || []).map((p) => p + 1).join(', ')} of {review.pageCount}
                </Chip>{' '}
                Snap the other page{review.pageCount - (review.pages?.length || 0) > 1 ? 's' : ''} to
                add {review.pageCount - (review.pages?.length || 0) > 1 ? 'them' : 'it'} to this
                paper.
              </p>
            )}

            {(() => {
              const note = writtenNote(reviewJobs);
              return note ? (
                <p className="small" role="status">
                  <Chip tone={note.tone}>{note.text}</Chip>
                </p>
              ) : null;
            })()}

            <p className="small">
              Tap a mark to flip it. Fix an answer and it re-marks itself.
              {review.source === 'sheet' && Object.keys(review.crops?.items || {}).length > 0 && !reviewJobs.length
                ? ' Type the written answers from the pictures.'
                : ''}
            </p>

            {(() => {
              const unsure = review.rows.filter((r) => r.flag).length;
              if (!unsure && !onlyUnsure) return null;
              return (
                <div className="adds" style={{ alignItems: 'center' }}>
                  <Chip tone={unsure ? 'warn' : 'mint'}>
                    {unsure ? `${unsure} to check` : 'All checked'}
                  </Chip>
                  <Button variant="pill" aria-pressed={onlyUnsure} onClick={() => setOnlyUnsure((v) => !v)}>
                    {onlyUnsure ? 'Show all items' : 'Show only these'}
                  </Button>
                </div>
              );
            })()}

            <ul className="rlist">
              {exam.items.map((it, i) => {
                const r = review.rows[i] || { ans: '', earned: 0 };
                if (onlyUnsure && !r.flag) return null;
                const m = itemMax(it);
                const flagLabel = r.flag ? FLAG_LABELS[r.flag] : '';
                const crop = review.crops?.items[i];
                return (
                  <li key={i} className={`rr${r.flag ? ' fl' : ''}${crop ? ' hasCrop' : ''}`}>
                    {crop && (
                      <img
                        className="crop"
                        src={crop}
                        alt={`What the student wrote for item ${i + 1}`}
                      />
                    )}
                    <span className="num">{i + 1}</span>
                    {it.type === 'essay' ? (
                      <textarea
                        className="in"
                        value={r.ans}
                        aria-label={`Student answer ${i + 1}`}
                        onChange={(e) => editStudentAnswer(i, e.target.value)}
                      />
                    ) : (
                      <input
                        className="in"
                        value={r.ans}
                        placeholder="Blank"
                        aria-label={`Student answer ${i + 1}`}
                        onChange={(e) => editStudentAnswer(i, e.target.value)}
                      />
                    )}

                    {it.type === 'enum' || it.type === 'essay' ? (
                      <span className="pe">
                        <input
                          type="number"
                          min="0"
                          max={m}
                          step="0.5"
                          value={fmt(r.earned)}
                          aria-label={`Points for item ${i + 1}`}
                          onChange={(e) => editPointsEarned(i, e.target.value)}
                        />
                        <span className="small">of {fmt(m)}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={`mk press ${r.earned > 0 ? 'ok' : 'no'}`}
                        aria-label={`Item ${i + 1}: ${r.earned > 0 ? 'right' : 'wrong'}. Tap to flip.`}
                        onClick={() => flipMark(i)}
                      >
                        <Icon
                          name={r.earned > 0 ? 'check' : 'close'}
                          size={22}
                          strokeWidth={2.8}
                        />
                      </button>
                    )}

                    <span className="sub">
                      Key <b>{keyText(it)}</b>
                      {r.flag ? (
                        <>
                          {' '}
                          · <i>{flagLabel}{r.reason ? `: ${r.reason}` : ''}</i>{' '}
                          {r.flag === 'near' ? (
                            <>
                              <button
                                type="button"
                                className="okBtn press"
                                aria-label={`Count item ${i + 1} on this paper`}
                                onClick={() => countNear(i)}
                              >
                                Count it
                              </button>{' '}
                              <button
                                type="button"
                                className="okBtn press"
                                aria-label={`Accept this answer to item ${i + 1} on every paper`}
                                onClick={() => acceptForEveryone(i)}
                              >
                                Accept for everyone
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="okBtn press"
                              aria-label={`Item ${i + 1} looks right`}
                              onClick={() => updateRow(i, { flag: '' })}
                            >
                              Looks right
                            </button>
                          )}
                        </>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>

            <Button variant="pri" full onClick={handleSaveReview}>
              <Icon name="check" size={22} strokeWidth={2.6} />
              Save {fmt(currentTotal)} / {fmt(mx)}
            </Button>

            <div className="adds" style={{ justifyContent: 'space-between' }}>
              <Button
                variant="pill"
                onClick={() => {
                  if (review.rid) {
                    setReview(null);
                    onGoToResults();
                    return;
                  }
                  closeOrAdvanceReview(review.qid);
                }}
              >
                {review.rid ? 'Cancel' : 'Skip this paper'}
              </Button>
              {review.rid && (
                <Button variant="pill" danger onClick={handleDeleteSavedResult}>
                  <Icon name="trash" size={16} />
                  {confirmDelete ? 'Tap again' : 'Delete'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {!review && (
        <Fab icon="camera" label="Snap a sheet" onClick={() => camInputRef.current?.click()} />
      )}

      {stackOpen && (
        <StackCamera
          exam={exam}
          onPhoto={(file) => addFiles([file])}
          onClose={() => setStackOpen(false)}
          onNoCamera={() => {
            setStackOpen(false);
            showToast('Can’t open the camera here. Tap Snap a sheet to use the phone’s camera.');
          }}
        />
      )}
    </>
  );
}
