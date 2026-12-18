import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Art, Icon } from '../components/Icon';
import { Reveal } from '../components/Reveal';
import { StatTile } from '../components/StatTile';
import { useToast } from '../components/Toast';
import { mpsTone, summary } from '../core/stats';
import { useStore } from '../lib/storage';

export function ExamListPane({
  isSide = false,
  activeExamId,
  onNewExam,
  onOpenExam,
  onLoadSample,
}: {
  isSide?: boolean;
  activeExamId?: string;
  onNewExam: () => void;
  onOpenExam: (id: string) => void;
  onLoadSample: () => void;
}) {
  const { exams, results, importableGuestData, importGuestWork } = useStore();
  const { showToast } = useToast();

  const sortedExams = exams.slice().sort((a, b) => b.at - a.at);

  const handleImportGuest = () => {
    const res = importGuestWork();
    showToast(
      res.importedExams > 0
        ? 'Moved to your account'
        : 'Everything in this browser is already in your account'
    );
  };

  return (
    <>
      <Reveal index={1} clip className="headRow" style={{ marginTop: 0 }}>
        <h1 className="title">Your exams</h1>
        {isSide && (
          <Button
            variant={exams.length > 0 ? 'pri' : 'pill'}
            style={{ height: 40, padding: '0 16px', fontSize: 14 }}
            onClick={onNewExam}
          >
            <Icon name="plus" size={16} strokeWidth={2.6} />
            New exam
          </Button>
        )}
      </Reveal>

      <Reveal index={2} className="bento">
        <StatTile
          highlight
          value={results.length}
          label={`paper${results.length === 1 ? '' : 's'} checked`}
        />
        <StatTile
          dark
          value={exams.length}
          label={`exam${exams.length === 1 ? '' : 's'} made`}
        />
      </Reveal>

      {exams.length > 0 && (
        <Reveal index={2} className="adds">
          <Link to="/app/record" className="btn pill press">
            <Icon name="sheet" size={16} />
            Class record
          </Link>
          <Link to="/app/classes" className="btn pill press">
            <Icon name="user" size={16} />
            Class lists
          </Link>
        </Reveal>
      )}

      {importableGuestData && importableGuestData.exams.length > 0 && (
        <div className="note" role="region" aria-label="Guest exams available to move">
          <p>
            {importableGuestData.exams.length} exam
            {importableGuestData.exams.length > 1 ? 's are' : ' is'} saved only in this browser.
          </p>
          <Button variant="pill" onClick={handleImportGuest}>
            Move to my account
          </Button>
        </div>
      )}

      <Reveal as="p" index={3} className="over label">
        The stack · newest first
      </Reveal>

      {sortedExams.length > 0 ? (
        <ul className="list">
          {sortedExams.map((ex, k) => {
            const S = summary(ex, results);
            const metaParts = [ex.subject, ex.section].filter(Boolean).join(' · ') || 'No subject yet';
            const mps = S ? Math.round(S.mps) : 0;
            return (
              <Reveal as="li" key={ex.id} index={4 + k}>
                <button
                  type="button"
                  className={`examCard press${S ? '' : ' empty'}${isSide && ex.id === activeExamId ? ' sel' : ''}`}
                  aria-current={isSide && ex.id === activeExamId ? 'true' : undefined}
                  onClick={() => onOpenExam(ex.id)}
                >
                  <span className="examCardTop">
                    <span className="over">
                      {metaParts} · {ex.items.length} items
                    </span>
                    {S ? (
                      <Chip tone={mpsTone(S.mps)}>MPS {mps}%</Chip>
                    ) : (
                      <Chip tone="grave">No papers yet</Chip>
                    )}
                  </span>
                  <span className="examCardTitle">{ex.title || 'Untitled exam'}</span>
                  {S && (
                    <span className="examCardBar">
                      <span className="barTrack" aria-hidden="true">
                        <i style={{ width: `${Math.min(100, Math.max(0, mps))}%` }} />
                      </span>
                      <span className="mono">
                        {S.n} paper{S.n === 1 ? '' : 's'}
                      </span>
                    </span>
                  )}
                </button>
              </Reveal>
            );
          })}
        </ul>
      ) : isSide ? (
        <div
          className="card"
          style={{
            background: 'var(--sunken)',
            boxShadow: 'none',
            border: '1px dashed var(--line)',
            textAlign: 'center',
            padding: '20px 16px',
          }}
        >
          <span className="small">Exams you create will appear here.</span>
        </div>
      ) : (
        <Reveal index={4} className="empty">
          <Art name="papers" />
          <p className="soft">No exams yet. Your red pen is on vacation.</p>
          <Button variant="ghost" onClick={onLoadSample}>
            Try a sample exam
          </Button>
        </Reveal>
      )}
    </>
  );
}
