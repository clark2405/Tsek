import { useState } from 'react';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Fab } from '../../components/Fab';
import { Art, Icon } from '../../components/Icon';
import { ListRow } from '../../components/ListRow';
import { Reveal } from '../../components/Reveal';
import { SegmentedToggle } from '../../components/SegmentedToggle';
import { StatTile } from '../../components/StatTile';
import { useToast } from '../../components/Toast';
import {
  fileName,
  fmt,
  resultsCSV,
  resultsTSV,
  summary,
} from '../../core/stats';
import { listFor, noPaperYet } from '../../core/roster';
import { slipsHTML } from '../../core/slips';
import type { Exam, ExamResult } from '../../core/types';
import { useAuth } from '../../lib/auth';
import { saveDownloadFile } from '../../lib/photo';
import { printHtml } from '../../lib/print';
import { useStore } from '../../lib/storage';

function formatDay(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ResultsTab({
  exam,
  onEditResult,
  onGoToCheck,
}: {
  exam: Exam;
  onEditResult: (res: ExamResult) => void;
  onGoToCheck: () => void;
}) {
  const { results, downloadService, sampleService, classLists } = useStore();
  // Camera only where photos can actually be read (inside a Claude artifact for now).
  const checkIcon = sampleService ? 'camera' : 'keyboard';
  const { showToast } = useToast();
  const [sortBy, setSortBy] = useState<'name' | 'score'>('name');
  const [slipAnswers, setSlipAnswers] = useState(true);
  const { profile } = useAuth();

  const S = summary(exam, results);
  if (!S) {
    return (
      <>
        <Reveal index={3} className="empty">
          <Art name="hourglass" />
          <p className="soft">No papers checked yet. The stack is patiently waiting.</p>
          <Button variant="ghost" onClick={onGoToCheck}>
            Check papers
          </Button>
        </Reveal>
        <Fab icon={checkIcon} label="Check more papers" onClick={onGoToCheck} />
      </>
    );
  }

  const rs = results
    .filter((r) => r.examId === exam.id)
    .slice()
    .sort(
      sortBy === 'score'
        ? (a, b) => b.total - a.total
        : (a, b) => String(a.name).localeCompare(String(b.name))
    );

  const handleCsv = async () => {
    const out = await saveDownloadFile(
      `Results - ${fileName(exam)}.csv`,
      resultsCSV(exam, results),
      downloadService
    );
    if (out.message) showToast(out.message);
  };

  const handleSlips = async () => {
    const html = slipsHTML(exam, results, {
      showAnswers: slipAnswers,
      school: profile?.school,
      teacher: profile?.displayName || profile?.name,
    });
    const res = await printHtml(html, `Result slips - ${fileName(exam)}.html`);
    if (res.message) showToast(res.message);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(resultsTSV(exam, results));
      showToast('Copied · paste it into Excel or Sheets');
    } catch {
      showToast('Couldn’t copy here');
    }
  };

  return (
    <>
      <Reveal index={3} className="bento">
        <StatTile
          highlight
          value={`${S.mps.toFixed(1)}%`}
          label={`class MPS · ${S.lvl.toLowerCase()}`}
        />
        <StatTile
          dark
          value={S.mean.toFixed(1)}
          label={`mean score of ${fmt(S.mx)}`}
        />
      </Reveal>

      <Reveal index={4} className="mini">
        <Chip tone="mint">
          {S.pass} of {S.n} at 75%+
        </Chip>
        <Chip>High {fmt(S.hi)}</Chip>
        <Chip>Low {fmt(S.lo)}</Chip>
        <Chip tone="grave">SD {S.sd.toFixed(2)}</Chip>
      </Reveal>

      <Reveal index={5} className="label">
        <span className="over">
          The class · {sortBy === 'score' ? 'top first' : 'A to Z'}
        </span>
        <SegmentedToggle
          small
          ariaLabel="Sort results"
          value={sortBy}
          onChange={setSortBy}
          options={[
            { value: 'name', label: 'A–Z' },
            { value: 'score', label: 'Score' },
          ]}
        />
      </Reveal>

      <ul className="list">
        {rs.map((r, k) => {
          const sec = r.section || exam.section || '';
          const meta = `${sec}${sec ? ' · ' : ''}${formatDay(r.at)}`;
          return (
            <Reveal as="li" key={r.id} index={Math.min(6 + k, 16)}>
              <ListRow
                avatarName={r.name}
                label={r.name || 'Unnamed student'}
                meta={meta}
                right={
                  <span className="score">
                    {fmt(r.total)}
                    <span> /{fmt(S.mx)}</span>
                  </span>
                }
                onClick={() => onEditResult(r)}
              />
            </Reveal>
          );
        })}
      </ul>

      {(() => {
        const roster = listFor(classLists, exam.section);
        if (!roster) return null;
        const missing = noPaperYet(
          roster.names,
          rs.map((r) => r.name)
        );
        return (
          <div className="note" role="region" aria-label="Learners with no paper yet">
            <p>
              {missing.length
                ? `No paper yet from ${missing.length} of ${roster.names.length} on the ${roster.section} list: ${missing.join('; ')}.`
                : `Every learner on the ${roster.section} list has a paper.`}
            </p>
          </div>
        );
      })()}

      <p className="over label">Take it with you</p>
      <div className="adds">
        <Button variant="pill" onClick={handleCsv}>
          <Icon name="download" size={18} />
          Download CSV
        </Button>
        <Button variant="pill" onClick={handleCopy}>
          <Icon name="copy" size={18} />
          Copy for Excel
        </Button>
        <Button variant="pill" onClick={onGoToCheck}>
          <Icon name={checkIcon} size={18} />
          Check more papers
        </Button>
      </div>

      <p className="over label">Result slips</p>
      <div className="card reportPick">
        <p className="small">
          One slip per student, six to a page, with the items to review and a line for a
          parent’s signature.
        </p>
        <label className="switch">
          <span>
            <span className="h3" style={{ display: 'block', fontSize: 16 }}>
              Show the right answers
            </span>
            <span className="small">Turn off if you will use this test again</span>
          </span>
          <input
            type="checkbox"
            checked={slipAnswers}
            onChange={(e) => setSlipAnswers(e.target.checked)}
          />
        </label>
        <div className="adds">
          <Button variant="pill" onClick={handleSlips}>
            <Icon name="print" size={18} />
            Print {S.n} slip{S.n > 1 ? 's' : ''}
          </Button>
        </div>
      </div>

      <Fab icon={checkIcon} label="Check more papers" onClick={onGoToCheck} />
    </>
  );
}
