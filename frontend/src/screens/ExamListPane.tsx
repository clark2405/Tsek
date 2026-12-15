import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Art, Icon } from '../components/Icon';
import { ListRow } from '../components/ListRow';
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
          value={exams.length}
          label={`exam${exams.length === 1 ? '' : 's'} made`}
        />
        <StatTile
          dark
          value={results.length}
          label={`paper${results.length === 1 ? '' : 's'} checked`}
        />
      </Reveal>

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
            const metaParts =
              [ex.subject, ex.section].filter(Boolean).join(' · ') || 'No subject yet';
            return (
              <Reveal as="li" key={ex.id} index={4 + k}>
                <ListRow
                  avatarName={ex.title || 'Untitled'}
                  avatarIcon={<Icon name="sheet" size={20} />}
                  label={ex.title || 'Untitled exam'}
                  meta={`${metaParts} · ${ex.items.length} items`}
                  selected={isSide && ex.id === activeExamId}
                  right={
                    S ? (
                      <Chip tone={mpsTone(S.mps)}>MPS {Math.round(S.mps)}%</Chip>
                    ) : (
                      <Chip tone="grave">No papers yet</Chip>
                    )
                  }
                  onClick={() => onOpenExam(ex.id)}
                />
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
