import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Art } from '../../components/Icon';
import { ReportCard } from '../../components/ReportCard';
import { Reveal } from '../../components/Reveal';
import { useToast } from '../../components/Toast';
import { itemTable, leastMasteredTable, mpsTable, tosTable } from '../../core/reports';
import { blankItem, TSHORT } from '../../core/scoring';
import {
  ANALYSIS_MIN,
  fileName,
  choiceStats,
  diffLabel,
  discLabel,
  itemStats,
  keyChecks,
  type ChoiceTag,
  type KeyCheck,
} from '../../core/stats';
import type { Exam, ExamItem } from '../../core/types';
import { useAuth } from '../../lib/auth';
import { isReadApiConfigured, postRemedial, ReadApiError, remedialBody } from '../../lib/readApi';
import { useStore } from '../../lib/storage';

const TAG_TEXT: Record<Exclude<ChoiceTag, ''>, string> = {
  upper: 'Fooled top scorers. Check the wording.',
  pull: 'Common wrong answer. Worth reteaching.',
  dead: 'Hardly anyone picks it. Make it more tempting.',
};

function answerLabel(it: ExamItem, opt: string): string {
  if (opt === 'blank') return 'Blank';
  if (opt === 'multi') return '2+ marked';
  if (it.type === 'tf') return opt === 'T' ? 'True' : opt === 'F' ? 'False' : opt;
  return opt;
}

/** The DepEd reports for one exam. With no papers yet, only the table of specifications. */
function DepEdReports({ exam, hasPapers }: { exam: Exam; hasPapers: boolean }) {
  const { results } = useStore();
  const { profile } = useAuth();
  if (!exam.items.length) return null;
  const details = [
    exam.title || 'Untitled exam',
    exam.subject,
    exam.section,
    exam.quarter ? `Quarter ${exam.quarter}` : '',
    profile?.school,
    profile?.displayName || profile?.name,
  ].filter((x): x is string => Boolean(x));
  const fileBase = fileName(exam);
  const untagged = !exam.items.some((it) => it.competency?.trim());
  return (
    <>
      <Reveal as="p" index={4} className="over label">
        For your DepEd reports
      </Reveal>
      {untagged && (
        <div className="note">
          <p>
            Add each item’s competency on the Key tab to fill in the competency and table of
            specifications reports.
          </p>
        </div>
      )}
      {hasPapers && (
        <>
          <ReportCard
            table={mpsTable(exam, results)}
            docTitle="Mean Percentage Score report"
            details={details}
            fileBase={fileBase}
            landscape
          />
          <ReportCard
            table={leastMasteredTable(exam, results)}
            docTitle="Least mastered competencies"
            details={details}
            fileBase={fileBase}
          />
          <ReportCard
            table={itemTable(exam, results)}
            docTitle="Item analysis"
            details={details}
            fileBase={fileBase}
            maxRows={5}
          />
        </>
      )}
      <ReportCard
        table={tosTable(exam)}
        docTitle="Table of specifications"
        details={details}
        fileBase={fileBase}
        landscape
      />
    </>
  );
}

/** Below this share right, an item goes into the retake or remedial quiz. */
const RETEACH_BELOW = 0.75;
const RETAKE_MAX = 10;

export function AnalysisTab({ exam }: { exam: Exam }) {
  const { results, updateExam, createExam } = useStore();
  const { status } = useAuth();
  const navigate = useNavigate();
  const [drafting, setDrafting] = useState(false);
  const { showToast } = useToast();
  const [confirmFix, setConfirmFix] = useState<number | null>(null);
  const confirmTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(confirmTimer.current), []);

  const examRes = results.filter((r) => r.examId === exam.id);
  const n = examRes.length;

  if (!n) {
    return (
      <>
        <Reveal index={3} className="empty">
          <Art name="hourglass" />
          <p className="soft">Item analysis shows up once papers are checked.</p>
        </Reveal>
        <DepEdReports exam={exam} hasPapers={false} />
      </>
    );
  }

  const st = itemStats(exam, results);
  const least = st
    .slice()
    .sort((a, b) => a.p - b.p)
    .slice(0, 5)
    .filter((s) => s.p < 0.75);
  const hard = st
    .filter((s) => s.p < RETEACH_BELOW)
    .sort((a, b) => a.p - b.p)
    .slice(0, RETAKE_MAX)
    .sort((a, b) => a.i - b.i);
  const canDraft = isReadApiConfigured && status === 'authenticated';

  const openNewExam = (title: string, items: Exam['items']) => {
    const ex = createExam({ section: exam.section });
    updateExam({ ...ex, title, subject: exam.subject, lenient: exam.lenient, items });
    navigate(`/app/exam/${ex.id}?tab=key`);
    window.scrollTo(0, 0);
  };

  const makeRetake = () => {
    openNewExam(
      `Retake: ${exam.title || 'Untitled exam'}`,
      hard.map((s) => ({ ...exam.items[s.i]! }))
    );
    showToast(`Retake made with ${hard.length} item${hard.length > 1 ? 's' : ''}. Edit it, then print.`);
  };

  const draftRemedial = async () => {
    setDrafting(true);
    try {
      const body = remedialBody(
        exam,
        hard.map((s) => ({ index: s.i, percent: s.p * 100 })),
        Math.min(20, Math.max(5, hard.length * 2))
      );
      const reply = await postRemedial(body);
      const items = reply.items.map((it) => ({ ...blankItem(it.type), ...it }));
      openNewExam(`Remedial: ${exam.title || 'Untitled exam'}`, items);
      showToast(`Claude drafted ${items.length} items. Check each one before printing.`);
    } catch (e) {
      showToast(e instanceof ReadApiError ? e.message : 'Couldn’t draft the quiz. Try again.');
    } finally {
      setDrafting(false);
    }
  };

  const checks = keyChecks(exam, results);
  const flagged = new Set(checks.map((c) => c.i));
  const suggested = new Map(checks.filter((c) => c.suggest).map((c) => [c.i, c.suggest!]));

  const fixKey = (c: KeyCheck) => {
    if (!c.suggest) return;
    if (confirmFix !== c.i) {
      setConfirmFix(c.i);
      window.clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => setConfirmFix(null), 3500);
      return;
    }
    window.clearTimeout(confirmTimer.current);
    setConfirmFix(null);
    const it = exam.items[c.i];
    updateExam(
      {
        ...exam,
        items: exam.items.map((x, j) => (j === c.i ? { ...x, key: c.suggest! } : x)),
      },
      true
    );
    showToast(
      `Item ${c.i + 1}: the key is now ${answerLabel(it, c.suggest)}. ${n} paper${n > 1 ? 's' : ''} re-marked.`
    );
  };

  return (
    <>
      {checks.length > 0 && (
        <Reveal index={3} className="feature">
          <span className="over">Check your key</span>
          <ul className="kcList">
            {checks.map((c) => {
              const it = exam.items[c.i];
              return (
                <li key={c.i}>
                  <span className="num">{c.i + 1}</span>
                  <p>
                    {c.suggest ? (
                      <>
                        {Math.round(c.upShare * 100)}% of your top scorers chose{' '}
                        <b>{answerLabel(it, c.suggest)}</b>, but the key says{' '}
                        <b>{answerLabel(it, it.key)}</b>.
                      </>
                    ) : (
                      <>
                        Lower scorers did better on this item than higher scorers. Check the{' '}
                        {it.type === 'id' || it.type === 'enum' ? 'accepted answers' : 'key'} and
                        the wording.
                      </>
                    )}
                  </p>
                  {c.suggest && (
                    <Button variant="pri" className="kcFix" onClick={() => fixKey(c)}>
                      {confirmFix === c.i
                        ? `Tap again to re-mark ${n} paper${n > 1 ? 's' : ''}`
                        : `Make ${answerLabel(it, c.suggest)} the key`}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="soft">
            If the key is right, the item may be confusing. Changing the key re-marks every paper,
            and marks you changed by hand stay.
          </p>
        </Reveal>
      )}

      <Reveal index={3} className="feature">
        <span className="over">{least.length ? 'Worth reteaching' : 'Nothing to reteach'}</span>
        {least.length ? (
          <>
            <span className="numeral">{least.map((s) => s.i + 1).join(', ')}</span>
            <p className="soft">
              {least.length > 1
                ? 'Your weakest items. Fewer than 75% of the class got each one right.'
                : 'Fewer than 75% of the class got this item right.'}
            </p>
          </>
        ) : (
          <p className="soft">Every item was answered right by at least 75% of the class. 🎉</p>
        )}
        {hard.length > 0 && (
          <div className="adds">
            <Button variant="pill" onClick={makeRetake}>
              {hard.length > 1
                ? `Make a retake of the ${hard.length} weakest items`
                : 'Make a retake of this item'}
            </Button>
            {canDraft && (
              <Button variant="pill" onClick={draftRemedial} disabled={drafting}>
                {drafting ? 'Claude is writing…' : 'Draft new questions with Claude'}
              </Button>
            )}
          </div>
        )}
      </Reveal>

      <DepEdReports exam={exam} hasPapers />

      {n < ANALYSIS_MIN && (
        <div className="note">
          <p>
            Only {n} paper{n > 1 ? 's' : ''} so far. Key checks, choice tips and discrimination
            start at {ANALYSIS_MIN} papers.
          </p>
        </div>
      )}

      <Reveal as="p" index={4} className="over label">
        Item by item
      </Reveal>

      <ul className="list">
        {st.map((s) => {
          const [dlLabel, dlTone] = diffLabel(s.p);
          const [dsLabel, dsTone] = discLabel(s.D);
          const key = s.it.type === 'mc' || s.it.type === 'tf' ? s.it.key : '';
          const pPercent = Math.round(s.p * 100);
          const choices = choiceStats(exam, results, s.i);
          return (
            <Reveal as="li" key={s.i} index={Math.min(5 + s.i, 16)} className="item">
              <div className="ihead">
                <span className="num">{s.i + 1}</span>
                <span className="small" style={{ color: 'var(--ink)' }}>
                  {key ? `Key ${key}` : TSHORT[s.it.type]}
                </span>
                <span className="pts" style={{ color: 'var(--ink)', fontSize: 15 }}>
                  {pPercent}% right
                </span>
              </div>
              <div className={`bar${s.p < 0.5 ? ' low' : ''}`}>
                <i style={{ width: `${pPercent}%` }} />
              </div>
              <div className="adds">
                <Chip tone={dlTone}>{dlLabel}</Chip>
                <Chip tone={dsTone}>
                  {dsLabel} · {s.D.toFixed(2)}
                </Chip>
                {flagged.has(s.i) && <Chip tone="warn">Check the key</Chip>}
              </div>
              {choices && (
                <ul className="choices" aria-label={`Answers chosen for item ${s.i + 1}`}>
                  {choices.map((ch) => {
                    // On an item that may be mis-keyed, the suggested answer isn't a
                    // "distractor": point back to the key check instead.
                    const isSuggested = suggested.get(s.i) === ch.opt;
                    const tag = isSuggested ? 'upper' : ch.tag;
                    const tagText = isSuggested
                      ? 'Most top scorers chose this. Is it the right answer?'
                      : ch.tag
                        ? TAG_TEXT[ch.tag]
                        : '';
                    return (
                      <li
                        key={ch.opt}
                        className={[ch.isKey ? 'key' : '', tag].filter(Boolean).join(' ')}
                      >
                        <span className="opt">
                          {answerLabel(s.it, ch.opt)}
                          {ch.isKey ? ' ✓' : ''}
                        </span>
                        <span className="bar">
                          <i style={{ width: `${Math.round(ch.share * 100)}%` }} />
                        </span>
                        <span className="cnt">{ch.n}</span>
                        {tagText && <span className="tag">{tagText}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Reveal>
          );
        })}
      </ul>

      <p className="small" style={{ marginTop: 20 }}>
        Difficulty is the share who got it right. Discrimination compares the top and bottom 27% of
        scorers. If strong students missed an item, check the key or the wording.
      </p>
    </>
  );
}
