import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TsekLogo } from '../components/Brand';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/Icon';
import { Reveal, useNavAnim } from '../components/Reveal';
import { StartupScreen } from '../components/StartupScreen';
import { ThemeToggle } from '../components/ThemeToggle';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';
import { useStore } from '../lib/storage';

const GRADE_OPTIONS = [
  'Kinder',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Senior High',
  'College',
];

export function OnboardingPage() {
  const { status, user, profile, completeOnboarding } = useAuth();
  const { importableGuestData, importGuestWork, createExam, addSampleExam } = useStore();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [name, setName] = useState(profile?.name || user?.name || '');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [school, setSchool] = useState(profile?.school || '');
  const [gradeLevels, setGradeLevels] = useState<string[]>(profile?.gradeLevels || []);
  const [sections, setSections] = useState<string[]>(profile?.sections || []);
  const [sectionDraft, setSectionDraft] = useState('');
  const [moveGuest, setMoveGuest] = useState(true);

  const navAnim = useNavAnim(`welcome:${step}`);

  useEffect(() => {
    if (status === 'guest') {
      navigate('/login', { replace: true });
    }
  }, [status, navigate]);

  if (status === 'loading' || !user) {
    return <StartupScreen />;
  }

  const toggleGrade = (grade: string) => {
    setGradeLevels((prev) =>
      prev.includes(grade) ? prev.filter((g) => g !== grade) : [...prev, grade]
    );
  };

  const addSection = () => {
    const clean = sectionDraft.trim();
    if (!clean) return;
    if (!sections.includes(clean)) {
      setSections((prev) => [...prev, clean]);
    }
    setSectionDraft('');
  };

  const removeSection = (sec: string) => {
    setSections((prev) => prev.filter((s) => s !== sec));
  };

  const persistAndFinish = async (dest: 'empty-list' | 'first-exam' | 'sample') => {
    await completeOnboarding({
      name: name.trim(),
      displayName: displayName.trim(),
      school: school.trim(),
      gradeLevels,
      sections,
    });

    if (importableGuestData && importableGuestData.exams.length > 0 && moveGuest) {
      const moved = importGuestWork();
      if (moved.importedExams > 0) {
        showToast('Moved guest exams to your account');
      }
    }

    if (dest === 'first-exam') {
      const ex = createExam({ section: sections[0] || '' });
      navigate(`/app/exam/${ex.id}?tab=key`, { replace: true });
      return;
    }

    if (dest === 'sample') {
      const { exam } = addSampleExam();
      showToast('Sample added · 14 made-up papers');
      navigate(`/app/exam/${exam.id}?tab=results`, { replace: true });
      return;
    }

    navigate('/app', { replace: true });
  };

  const progressPct = (step / 4) * 100;

  return (
    <div className={`entryShell${navAnim ? ' anim' : ''}`}>
      <aside className="entryShowcase" aria-label="Teacher desk preview">
        <Link to="/" className="brandMark">
          <TsekLogo markSize={34} wordmarkHeight={21} />
        </Link>
        <div className="over">Live desk preview</div>
        <p className="heroTitle" style={{ fontSize: 'clamp(36px, 4vw, 56px)' }}>
          {displayName.trim() || name.trim() || "Ma'am Reyes"}’s Desk
        </p>
        <div className="card" style={{ maxWidth: 460, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="over">School</div>
              <div className="h3" style={{ marginTop: 4 }}>
                {school.trim() || 'Your school'}
              </div>
            </div>
            <Chip tone="mint">Step {step} / 4</Chip>
          </div>
          <div>
            <div className="over" style={{ marginBottom: 8 }}>
              Grade levels
            </div>
            <div className="adds">
              {gradeLevels.length > 0 ? (
                gradeLevels.map((g) => <Chip key={g}>{g}</Chip>)
              ) : (
                <span className="small">Select grade levels on the right</span>
              )}
            </div>
          </div>
          <div>
            <div className="over" style={{ marginBottom: 8 }}>
              Sections (pre-fills exams)
            </div>
            <div className="adds">
              {sections.length > 0 ? (
                sections.map((s) => (
                  <Chip key={s} tone="mint">
                    {s}
                  </Chip>
                ))
              ) : (
                <span className="small">e.g. 6 - Sampaguita</span>
              )}
            </div>
          </div>
        </div>
      </aside>

      <main className="entryFormPane">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span className="over">Welcome to Tsek · ({step}/4)</span>
          <div className="headActions">
            {step < 4 && (
              <button
                type="button"
                className="navLink press"
                style={{ border: 0, background: 'none' }}
                onClick={() => setStep(step + 1)}
              >
                Skip
              </button>
            )}
            <ThemeToggle />
          </div>
        </div>

        <div className="progressTrack" aria-hidden="true">
          <div className="progressFill" style={{ width: `${progressPct}%` }} />
        </div>

        {step === 1 && (
          <Reveal index={1} className="card">
            <span className="over">01 · Your name</span>
            <h1 className="title">What do students call you?</h1>
            <label className="field">
              <span className="fieldLabel">Full name</span>
              <input
                className="in"
                placeholder="Elena Reyes"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="fieldLabel">What students call you</span>
              <input
                className="in"
                placeholder="Ma'am Reyes"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>
            <Button variant="pri" full onClick={() => setStep(2)}>
              Continue
              <Icon name="chevronRight" size={18} strokeWidth={2.6} />
            </Button>
          </Reveal>
        )}

        {step === 2 && (
          <Reveal index={1} className="card">
            <span className="over">02 · School &amp; grades</span>
            <h1 className="title">Where and what do you teach?</h1>
            <label className="field">
              <span className="fieldLabel">School (optional)</span>
              <input
                className="in"
                placeholder="Sampaguita Elementary School"
                value={school}
                onChange={(e) => setSchool(e.target.value)}
              />
            </label>
            <div className="field">
              <span className="fieldLabel">Grade levels taught</span>
              <div className="pillGrid">
                {GRADE_OPTIONS.map((g) => {
                  const on = gradeLevels.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={on}
                      className={`choicePill press${on ? ' on' : ''}`}
                      onClick={() => toggleGrade(g)}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid2">
              <Button variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button variant="pri" onClick={() => setStep(3)}>
                Continue
              </Button>
            </div>
          </Reveal>
        )}

        {step === 3 && (
          <Reveal index={1} className="card">
            <span className="over">03 · Sections</span>
            <h1 className="title">Add your class sections</h1>
            <p className="soft">Pre-fills new exams automatically.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="in"
                placeholder="e.g. 6 - Sampaguita"
                aria-label="New section name"
                value={sectionDraft}
                onChange={(e) => setSectionDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSection();
                  }
                }}
              />
              <Button variant="pill" style={{ height: 52 }} onClick={addSection}>
                Add
              </Button>
            </div>

            {sections.length > 0 && (
              <div className="pillGrid" aria-label="Added sections">
                {sections.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className="choicePill on press"
                    onClick={() => removeSection(sec)}
                    title="Remove section"
                  >
                    {sec} ×
                  </button>
                ))}
              </div>
            )}

            <div className="grid2">
              <Button variant="ghost" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button variant="pri" onClick={() => setStep(4)}>
                Continue
              </Button>
            </div>
          </Reveal>
        )}

        {step === 4 && (
          <Reveal index={1} className="card">
            <span className="over">04 · Ready</span>
            <h1 className="title">
              {displayName.trim() ? `All set, ${displayName.trim()}.` : 'Your desk is ready.'}
            </h1>
            <p className="soft">Start with a blank exam, sample quiz, or your empty list.</p>

            {importableGuestData && importableGuestData.exams.length > 0 && (
              <div className="note" style={{ marginTop: 0 }}>
                <div style={{ flex: '1 1 200px' }}>
                  <Chip tone="mint">Guest work found</Chip>
                  <p style={{ marginTop: 8 }}>
                    Move your {importableGuestData.exams.length} browser exam
                    {importableGuestData.exams.length > 1 ? 's' : ''} and{' '}
                    {importableGuestData.results.length} checked paper
                    {importableGuestData.results.length === 1 ? '' : 's'} into your account?
                  </p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    aria-label="Move guest work into account"
                    checked={moveGuest}
                    onChange={(e) => setMoveGuest(e.target.checked)}
                  />
                </label>
              </div>
            )}

            <div style={{ display: 'grid', gap: 10 }}>
              <Button variant="pri" full onClick={() => persistAndFinish('first-exam')}>
                Make your first exam
              </Button>
              <Button variant="ghost" full onClick={() => persistAndFinish('sample')}>
                Explore a sample exam first
              </Button>
              <Button variant="pill" full onClick={() => persistAndFinish('empty-list')}>
                Go to my exams list
              </Button>
            </div>

            <Button variant="ghost" onClick={() => setStep(3)}>
              Back
            </Button>
          </Reveal>
        )}
      </main>
    </div>
  );
}
