import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { SyncChip } from '../components/Chip';
import { Fab } from '../components/Fab';
import { Art, Icon } from '../components/Icon';
import { Reveal, useNavAnim } from '../components/Reveal';
import { ExamListSkeleton } from '../components/Skeleton';
import { ThemeToggle } from '../components/ThemeToggle';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';
import { useStore } from '../lib/storage';
import { ExamListPane } from './ExamListPane';
import { ExamScreen, type ExamTabName } from './ExamScreen';

function useIsWide(): boolean {
  const [wide, setWide] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(min-width: 960px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 960px)');
    const onChange = () => setWide(mq.matches);
    setWide(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return wide;
}

function AppTopBar() {
  const { status, profile, user, signOut } = useAuth();
  const { syncState } = useStore();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const label = profile?.displayName ? `${profile.displayName} · Tsek` : 'Exam checker';

  return (
    <header className="appTopBar">
      <div className="appTopLeft">
        <Link to="/" className="brandMark">
          <span className="brandBadge" aria-hidden="true">
            <Icon name="check" size={18} strokeWidth={2.8} />
          </span>
          Tsek
        </Link>
        <span className="over">{label}</span>
        <SyncChip state={syncState} />
      </div>
      <div className="headActions">
        <ThemeToggle />
        <Link to="/" className="navLink">
          Home
        </Link>
        {status === 'authenticated' ? (
          <button
            type="button"
            className="navLink press"
            style={{ border: 0, background: 'none' }}
            onClick={async () => {
              await signOut();
              showToast('Signed out');
              navigate('/login');
            }}
            title={user?.email || 'Signed in'}
          >
            Sign out
          </button>
        ) : (
          <Link to="/login" className="navLink">
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

export function AppShell() {
  const { examId } = useParams<{ examId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { exams, loaded, getExam, createExam, addSampleExam } = useStore();
  const { showToast } = useToast();
  const isWideQuery = useIsWide();

  const wideSplit = isWideQuery && loaded;
  const sortedExams = exams.slice().sort((a, b) => b.at - a.at);
  const activeExam = examId ? getExam(examId) : wideSplit ? sortedExams[0] : undefined;

  const rawTab = searchParams.get('tab');
  const initialTab: ExamTabName | undefined =
    rawTab === 'key' || rawTab === 'check' || rawTab === 'results' || rawTab === 'analysis'
      ? rawTab
      : undefined;

  const navAnim = useNavAnim(`${examId || 'list'}:${rawTab || ''}`);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('isWide', wideSplit);
    return () => {
      document.body.classList.remove('isWide');
    };
  }, [wideSplit]);

  const handleNewExam = () => {
    const defaultSection = profile?.sections?.[0] || '';
    const ex = createExam({ section: defaultSection });
    navigate(`/app/exam/${ex.id}?tab=key`);
    window.scrollTo(0, 0);
    window.setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active.tagName === 'BUTTON') {
        document.querySelector<HTMLInputElement>('[data-f=title]')?.focus();
      }
    }, 50);
  };

  const handleOpenExam = (id: string) => {
    navigate(`/app/exam/${id}`);
    window.scrollTo(0, 0);
  };

  const handleLoadSample = () => {
    const { exam } = addSampleExam();
    showToast('Sample added · 14 made-up papers');
    navigate(`/app/exam/${exam.id}?tab=results`);
    window.scrollTo(0, 0);
  };

  if (!loaded) {
    return (
      <main className="wrap">
        <ExamListSkeleton />
      </main>
    );
  }

  if (wideSplit) {
    return (
      <div className={`wrap wide${navAnim ? ' anim' : ''}`}>
        <AppTopBar />
        <div className="split">
          <aside id="side" aria-label="Exams list">
            <ExamListPane
              isSide
              activeExamId={activeExam?.id}
              onNewExam={handleNewExam}
              onOpenExam={handleOpenExam}
              onLoadSample={handleLoadSample}
            />
          </aside>
          <main id="pane">
            {activeExam ? (
              <ExamScreen
                exam={activeExam}
                initialTab={initialTab}
                isWideSplit
                onBack={() => navigate('/app')}
                onDeleted={() => navigate('/app')}
              />
            ) : (
              <Reveal index={2} className="empty pick">
                <Art name="papers" />
                <h2 className="title">Ready for your first quiz</h2>
                <p className="soft">No exams yet. Your red pen is on vacation.</p>
                <div className="adds" style={{ justifyContent: 'center', marginTop: 8 }}>
                  <Button variant="pri" onClick={handleNewExam}>
                    <Icon name="plus" size={18} strokeWidth={2.6} />
                    Create first exam
                  </Button>
                  <Button variant="ghost" onClick={handleLoadSample}>
                    Try a sample exam
                  </Button>
                </div>
              </Reveal>
            )}
          </main>
        </div>
      </div>
    );
  }

  return (
    <main className={`wrap${navAnim ? ' anim' : ''}`}>
      {activeExam ? (
        <ExamScreen
          exam={activeExam}
          initialTab={initialTab}
          isWideSplit={false}
          onBack={() => {
            navigate('/app');
            window.scrollTo(0, 0);
          }}
          onDeleted={() => {
            navigate('/app');
            window.scrollTo(0, 0);
          }}
        />
      ) : (
        <>
          <AppTopBar />
          <ExamListPane
            onNewExam={handleNewExam}
            onOpenExam={handleOpenExam}
            onLoadSample={handleLoadSample}
          />
          <Fab icon="plus" label="New exam" onClick={handleNewExam} />
        </>
      )}
    </main>
  );
}
