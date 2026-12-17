import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TsekWordmark } from '../components/Brand';
import { Reveal, useNavAnim } from '../components/Reveal';
import { ThemeToggle } from '../components/ThemeToggle';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';
import { HANDWRITING_READING_LIVE } from '../lib/features';
import { useStore } from '../lib/storage';

/** The sample paper on the hero: which bubble is shaded, and the key. */
const HERO_ROWS = [
  { shaded: 1, key: 1 },
  { shaded: 2, key: 2 },
  { shaded: 0, key: 3 },
  { shaded: 3, key: 3 },
] as const;

/** Items 5–40 of the sample paper, already marked: 35 right. */
const HERO_REST = 35;
const HERO_TOTAL = 40;

const QUESTION_TYPES = [
  'multiple choice',
  'true or false',
  'identification',
  'enumeration',
  'essays with a rubric',
  'MPS',
  'item analysis',
];

function CheckMark({ delay = 0 }: { delay?: number }) {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24">
      <path className="penStroke" style={{ animationDelay: `${delay}s` }} d="M4 13 L10 19 L21 5" />
    </svg>
  );
}

function CrossMark({ delay = 0 }: { delay?: number }) {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24">
      <path className="penStroke" style={{ animationDelay: `${delay}s` }} d="M5 5 L19 19 M19 5 L5 19" />
    </svg>
  );
}

/** A loose red-pen loop drawn around a score. */
function PenRing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 190 90" className={`penRing ${className}`.trim()}>
      <path d="M24 50 C18 18 84 6 136 10 C180 14 186 40 176 60 C162 84 94 86 52 80 C22 76 10 56 32 32" />
    </svg>
  );
}

function Bubbles({ count, filled, size = 'lg' }: { count: number; filled: number; size?: 'lg' | 'sm' }) {
  return (
    <>
      {Array.from({ length: count }, (_, b) => (
        <span key={b} className={`bub ${size}${b === filled ? ' on' : ''}`} />
      ))}
    </>
  );
}

export function LandingPage() {
  const { status, isPreviewAuth } = useAuth();
  const { addSampleExam } = useStore();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const navAnim = useNavAnim('landing');

  // Marks on the hero sheet. A teacher can flip any of them, like in the app.
  const [marks, setMarks] = useState<boolean[]>(() =>
    HERO_ROWS.map((row) => row.shaded === row.key)
  );
  const heroScore = HERO_REST + marks.filter(Boolean).length;

  const startTo = status === 'authenticated' ? '/app' : '/login';

  const handleTryGuest = () => {
    const { exam } = addSampleExam();
    showToast('Sample added · 14 made-up papers');
    navigate(`/app/exam/${exam.id}?tab=results`);
    window.scrollTo(0, 0);
  };

  return (
    <div className={`landing${navAnim ? ' anim' : ''}`}>
      <header className="lnNav">
        <Link to="/" className="brandMark" aria-label="Tsek home">
          <TsekWordmark height={23} />
        </Link>
        <nav className="lnLinks" aria-label="Primary">
          <a href="#how" className="hideMobile">
            How it works
          </a>
          <a href="#deped" className="hideMobile">
            DepEd reports
          </a>
          <a href="#faq" className="hideMobile">
            FAQ
          </a>
          <ThemeToggle />
          <Link to={startTo}>{status === 'authenticated' ? 'Open app' : 'Sign in'}</Link>
          <Link to={startTo} className="btn ink sm press hideMobile">
            Start free
          </Link>
        </nav>
      </header>

      <main>
        <section className="lnHero" id="top">
          <div className="lnHeroCopy">
            <Reveal as="p" index={0} className="over">
              Free · For Filipino teachers · Works with no signal
            </Reveal>
            <Reveal index={1}>
              <h1 className="heroTitle">
                Snap the papers.{' '}
                <span className="hl">
                  Tsek<span className="tick">✓</span>
                </span>{' '}
                does the checking.
              </h1>
            </Reveal>
            <Reveal as="p" index={2} className="heroLead">
              Print the Tsek sheet, photograph each paper, and the score is on your phone in under a
              second. You confirm anything unclear before it's saved.
            </Reveal>
            <Reveal index={3} className="heroCtas">
              <Link to={startTo} className="btn pri lg press">
                Start checking free
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" className="ctaTick">
                  <path d="M4 13 L10 19 L21 5" />
                </svg>
              </Link>
              <button type="button" className="btn line lg press" onClick={handleTryGuest}>
                Try a sample exam
              </button>
            </Reveal>
            {!HANDWRITING_READING_LIVE && (
              <Reveal as="p" index={4} className="small comingSoon">
                Tsek reads shaded bubbles. Reading handwriting is coming; for now you type the written
                answers.
              </Reveal>
            )}
          </div>

          <Reveal index={3} className="heroSheetWrap">
            <div className="heroSheetBack" aria-hidden="true" />
            <div className="heroSheet" aria-label="A sample Tsek sheet, checked. Tap a mark to flip it." role="group">
              <span className="fid tl" aria-hidden="true" />
              <span className="fid tr" aria-hidden="true" />
              <span className="fid bl" aria-hidden="true" />
              <span className="fid br" aria-hidden="true" />
              <span className="scanLine" aria-hidden="true" />

              <div className="sheetHead">
                <span className="mono">SCIENCE 7 · LONG TEST</span>
                <span className="hand">Ana Dizon</span>
              </div>

              <div className="sheetRows">
                {HERO_ROWS.map((row, i) => {
                  const ok = marks[i];
                  return (
                    <div className="sheetRow" key={i}>
                      <span className="mono">{i + 1}</span>
                      <Bubbles count={4} filled={row.shaded} />
                      <button
                        type="button"
                        className="markBtn press"
                        aria-label={`Sample item ${i + 1}: ${ok ? 'right' : 'wrong'}. Tap to flip.`}
                        onClick={() => setMarks((prev) => prev.map((m, k) => (k === i ? !m : m)))}
                      >
                        {ok ? <CheckMark delay={0.3 * i} /> : <CrossMark delay={0.3 * i} />}
                      </button>
                    </div>
                  );
                })}
                <div className="sheetRow">
                  <span className="mono">5</span>
                  <span className="bub lg on" />
                  <span className="bub lg faint" />
                  <span className="bub lg" />
                  <span className="bub lg" />
                  <span className="lookAgain">Look again</span>
                </div>
              </div>

              <div className="sheetWritten">
                <span className="mono">6. WHAT DO PLANTS NEED TO MAKE FOOD?</span>
                <span className="hand">sunlight, water, carbon dioxide</span>
              </div>

              <div className="sheetFoot">
                <span className="barcode" aria-hidden="true" />
                <div className="ringScore">
                  <PenRing className="loop" />
                  <span className="hand" aria-live="polite">
                    <span data-testid="hero-score">{heroScore}</span>/{HERO_TOTAL}
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        <section className="lnBand" aria-label="How a paper gets checked">
          <ol className="bandGrid">
            <li className="bandStep">
              <span className="over">1 · The key</span>
              <span className="keyLetters">
                BCADB
                <br />
                ACDBA
                <br />
                TFTTF
              </span>
              <span className="bandFoot">Type or paste the whole key at once.</span>
            </li>
            <li className="bandStep">
              <span className="over">2 · The sheet</span>
              <div className="miniSheet" aria-hidden="true">
                <span className="fid tl" />
                <span className="fid tr" />
                <span className="fid bl" />
                <span className="fid br" />
                {[1, 2, 0].map((filled, r) => (
                  <div className="miniRow" key={r}>
                    <span className="mono">{r + 1}</span>
                    <Bubbles count={4} filled={filled} size="sm" />
                  </div>
                ))}
                <span className="barcode sm" />
              </div>
              <span className="bandFoot">Print it on short bond or A4.</span>
            </li>
            <li className="bandStep">
              <span className="over">3 · The photo</span>
              <div className="miniPhoto" aria-hidden="true">
                <span className="paper" />
                <span className="corner tl" />
                <span className="corner tr" />
                <span className="corner bl" />
                <span className="corner br" />
              </div>
              <span className="bandFoot">Tsek finds the corners and straightens it, on the phone.</span>
            </li>
            <li className="bandStep">
              <span className="over">4 · The score</span>
              <div className="ringScore big">
                <PenRing />
                <span className="hand">38/40</span>
              </div>
              <span className="bandFoot">2 answers flagged for you to look at. Then save.</span>
            </li>
          </ol>
        </section>

        <div className="marquee" aria-hidden="true">
          <div className="marqueeTrack">
            {[...QUESTION_TYPES, ...QUESTION_TYPES].map((t, i) => (
              <span key={i}>
                {t} <span className="tick">✓</span>
              </span>
            ))}
          </div>
        </div>

        <section className="lnSplit" id="how">
          <div className="lnSplitHead">
            <p className="over">Part I · Directions</p>
            <h2 className="h2">
              Checking 40 papers, before your <span className="hl">coffee</span> cools.
            </h2>
          </div>
          <ol className="directions">
            <li>
              <span className="dirNum">1.</span>
              <div>
                <h3 className="h3">Make the key.</h3>
                <p>Multiple choice, true/false, identification with other accepted answers, enumeration, essays.</p>
              </div>
            </li>
            <li>
              <span className="dirNum">2.</span>
              <div>
                <h3 className="h3">Print the sheet.</h3>
                <p>Up to 4 pages, made for your exam. No printer? Type the answers in instead.</p>
              </div>
            </li>
            <li>
              <span className="dirNum">3.</span>
              <div>
                <h3 className="h3">Snap each paper.</h3>
                <p>Bubbles are read on your phone. Photos aren't kept, and it works with no signal.</p>
              </div>
            </li>
            <li>
              <span className="dirNum">4.</span>
              <div>
                <h3 className="h3">Confirm and save.</h3>
                <p>Tsek never guesses quietly. Double marks and faint erasures come to you first.</p>
              </div>
            </li>
          </ol>
        </section>

        <section className="lnBento" id="deped">
          <div className="lnBentoHead">
            <h2 className="h2">
              After the checking, the <span className="hl">paperwork</span>.
            </h2>
            <p className="over">Part II · Analysis</p>
          </div>
          <article className="tile hi">
            <span className="over">Class MPS</span>
            <span className="tileBig">88.2</span>
            <span className="tileFoot">Closely approximating mastery, by DepEd's levels. Ready for your MPS report.</span>
          </article>
          <article className="tile">
            <span className="over">Least mastered</span>
            <div className="bars">
              {[
                ['#07', 31, true],
                ['#14', 44, false],
                ['#22', 52, false],
              ].map(([n, p, low]) => (
                <div className="barRow" key={n as string}>
                  <span className="mono">{n}</span>
                  <span className="barTrack">
                    <i className={low ? 'low' : ''} style={{ width: `${p}%` }} />
                  </span>
                  <span className="barPct">{p}%</span>
                </div>
              ))}
            </div>
            <span className="tileFoot soft">Difficulty and discrimination for every item, and what to reteach.</span>
          </article>
          <article className="tile ink">
            <span className="over">Yours alone</span>
            <span className="tileStatement">We don't keep your students' papers.</span>
            <span className="tileFoot">
              Photos are read on your phone and thrown away. Built for the Data Privacy Act of 2012 (RA 10173).
            </span>
          </article>
          <article className="tile wide">
            <div>
              <span className="over">Try it first</span>
              <h3 className="h3">A Science 6 quiz with 14 made-up papers, already checked.</h3>
              <p className="soft">No account needed. Your work moves in when you sign up.</p>
            </div>
            <div className="heroCtas">
              <button type="button" className="btn pri press" onClick={handleTryGuest}>
                Open the sample
              </button>
              <Link to="/login" className="btn line press">
                {isPreviewAuth ? 'Set up Tsek' : 'Create a free account'}
              </Link>
            </div>
          </article>
        </section>

        <section className="lnSplit" id="faq">
          <h2 className="h2">Questions teachers ask.</h2>
          <div className="faqList">
            <details className="faqItem" open>
              <summary>Is it really free?</summary>
              <p>
                Yes. Answer keys, printable sheets, checking, MPS, item analysis and Excel exports
                are free for teachers.
              </p>
            </details>
            <details className="faqItem">
              <summary>Does it work with no signal?</summary>
              <p>
                Yes. Keys, checking, results and item analysis keep saving on your phone, and sync
                when you're back online.
              </p>
            </details>
            <details className="faqItem">
              <summary>Is my students' data safe?</summary>
              <p>
                Tsek is built for RA 10173, the Data Privacy Act. Photos are read on your phone and
                never stored.
              </p>
            </details>
            <details className="faqItem">
              <summary>What if my answer key had a mistake?</summary>
              <p>
                Fix the key once and Tsek re-marks every saved paper, keeping the marks you flipped
                by hand.
              </p>
            </details>
            <details className="faqItem">
              <summary>Will it work on my Android phone?</summary>
              <p>Yes. It runs in your phone's browser, so there's nothing to install.</p>
            </details>
          </div>
        </section>
      </main>

      <footer className="lnFooter">
        <div className="lnFooterIn">
          <Link to={startTo} className="footerGiant" aria-label="Tsek na. Start checking">
            tsek<span className="hiTick">✓</span>na.
          </Link>
          <div className="footerRow">
            <span>Made for Filipino teachers. Your red pen is on vacation.</span>
            <span className="footerLinks">
              <Link to="/app">Open app</Link>
              <Link to="/login">Sign in</Link>
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms of Use</Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
