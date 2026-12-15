import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TsekLogo, TsekWordmark } from '../components/Brand';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/Icon';
import { Reveal, useNavAnim } from '../components/Reveal';
import { ThemeToggle } from '../components/ThemeToggle';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';
import { HANDWRITING_READING_LIVE } from '../lib/features';
import { useStore } from '../lib/storage';

const DESK_TABS = [
  { id: 'key', num: '01', label: 'Key', chip: '20 items · 26 pts', foot: 'Paste BCADB ACDBA or write questions & choices.' },
  { id: 'sheet', num: '02', label: 'Print', chip: 'A4 Sheet + Test', foot: 'Print the questionnaire, the bubble sheet, or both.' },
  { id: 'scan', num: '03', label: 'Scan', chip: 'Teacher confirms', foot: 'Tap any mark to flip it. Nothing saves unconfirmed.' },
  { id: 'mps', num: '04', label: 'MPS', chip: 'DepEd mastery', foot: 'Instant DepEd mastery band & 1-tap Excel export.' },
] as const;

type DeskTabId = (typeof DESK_TABS)[number]['id'];

export function LandingPage() {
  const { status, isPreviewAuth } = useAuth();
  const { addSampleExam } = useStore();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const navAnim = useNavAnim('landing');

  const [tab, setTab] = useState<DeskTabId>('key');
  const [printView, setPrintView] = useState<'sheet' | 'questionnaire'>('questionnaire');
  const [paused, setPaused] = useState(false);
  const [heroKeys, setHeroKeys] = useState<string[]>(['B', 'C', 'A', 'D']);
  const [scanMarks, setScanMarks] = useState<boolean[]>([true, true, false, true]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setTab((prev) => {
        const idx = DESK_TABS.findIndex((t) => t.id === prev);
        return DESK_TABS[(idx + 1) % DESK_TABS.length].id;
      });
    }, 4200);
    return () => window.clearInterval(id);
  }, [paused]);

  // Modern Web Guidance scroll-entry-exit-effects fallback for browsers without CSS view()
  useEffect(() => {
    if (typeof window === 'undefined' || !rootRef.current) return;
    const supportsViewTimeline =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('(animation-timeline: view()) and (animation-range: entry)');
    const noReducedMotion = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;

    if (supportsViewTimeline || !noReducedMotion || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const targets = rootRef.current.querySelectorAll<HTMLElement>('.scrollReveal');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const ratio = Math.min(1, entry.intersectionRatio * 2.2);
          el.style.opacity = String(0.25 + ratio * 0.75);
          el.style.transform = `translateY(${Math.round((1 - ratio) * 18)}px)`;
        }
      },
      { threshold: [0, 0.15, 0.35, 0.6, 1] }
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const handleTryGuest = () => {
    const { exam } = addSampleExam();
    showToast('Sample added · 14 made-up papers');
    navigate(`/app/exam/${exam.id}?tab=results`);
    window.scrollTo(0, 0);
  };

  const activeMeta = DESK_TABS.find((t) => t.id === tab) ?? DESK_TABS[0];
  const scanScore = 22 + scanMarks.filter(Boolean).length;

  return (
    <div ref={rootRef} className={`landingShell${navAnim ? ' anim' : ''}`}>
      <header className="topNav rv" style={{ '--i': 0 } as React.CSSProperties}>
        <Link to="/" className="brandMark">
          <TsekLogo markSize={34} wordmarkHeight={21} />
        </Link>
        <nav className="navLinks" aria-label="Primary">
          <a href="#how-it-works" className="navLink hideMobile">
            Workflow
          </a>
          <a href="#mastery" className="navLink hideMobile">
            Mastery
          </a>
          <a href="#faq" className="navLink hideMobile">
            FAQ
          </a>
          <ThemeToggle />
          <Link to={status === 'authenticated' ? '/app' : '/login'} className="navLink">
            {status === 'authenticated' ? 'Open app' : 'Sign in'}
          </Link>
          <Link
            to={status === 'authenticated' ? '/app' : '/login'}
            className="btn pill press hideMobile"
          >
            Start checking free
          </Link>
        </nav>
      </header>

      <main>
        {/* Full-viewport asymmetric Hero */}
        <section className="heroSection">
          <div className="heroCopy">
            <Reveal as="p" index={0} className="over">
              Print + Snap + Tsek
            </Reveal>
            <Reveal index={1} clip>
              <h1 className="heroTitle">Paper exams, checked in one snap.</h1>
            </Reveal>
            <Reveal as="p" index={2} className="heroLead">
              Print the test &amp; answer sheet. Snap the stack. Confirm every score.
            </Reveal>
            <Reveal index={3} className="heroCtas">
              <Link to={status === 'authenticated' ? '/app' : '/login'} className="btn pri press">
                Start checking free
                <Icon name="chevronRight" size={18} strokeWidth={2.6} />
              </Link>
              <Button variant="ghost" onClick={handleTryGuest}>
                Try sample class
              </Button>
            </Reveal>
            {!HANDWRITING_READING_LIVE && (
              <Reveal as="p" index={4} className="small comingSoon">
                <Chip>Coming soon</Chip>
                <span>
                  Reading handwriting. Tsek reads shaded bubbles now; you type the written answers.
                </span>
              </Reveal>
            )}
          </div>

          {/* Interactive 4-stage Desk */}
          <Reveal index={4} className="deskStage">
            <div
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
              onFocus={() => setPaused(true)}
              style={{ display: 'grid', gap: 16 }}
            >
              <div className="deskRail">
                <div className="deskTabs" role="tablist" aria-label="Core Tsek workflow">
                  {DESK_TABS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === item.id}
                      className={`deskTabBtn press${tab === item.id ? ' on' : ''}`}
                      onClick={() => {
                        setPaused(true);
                        setTab(item.id);
                      }}
                    >
                      <span className="deskTabNum">{item.num}</span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
                <Chip tone={tab === 'scan' ? 'warn' : 'mint'}>{activeMeta.chip}</Chip>
              </div>

              <div className="deskCanvas" role="tabpanel" aria-label={activeMeta.label}>
                {tab === 'key' && (
                  <div style={{ display: 'grid', gap: 14 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <strong style={{ fontSize: 18 }}>Science 6 · Plants Quiz</strong>
                      <span className="small">Tap bubbles to edit key</span>
                    </div>
                    <div style={{ display: 'grid', gap: 10 }}>
                      {heroKeys.map((chosen, rowIdx) => (
                        <div
                          key={rowIdx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            background: 'var(--surface)',
                            padding: '8px 12px',
                            borderRadius: 16,
                            border: '1px solid var(--line)',
                          }}
                        >
                          <span className="num">{rowIdx + 1}</span>
                          <div className="letters">
                            {['A', 'B', 'C', 'D'].map((letter) => (
                              <button
                                key={letter}
                                type="button"
                                className={`lt press${chosen === letter ? ' on' : ''}`}
                                style={{ width: 34, height: 34, fontSize: 13 }}
                                aria-label={`Sample key item ${rowIdx + 1} ${letter}`}
                                onClick={() => {
                                  setPaused(true);
                                  setHeroKeys((prev) =>
                                    prev.map((k, i) => (i === rowIdx ? letter : k))
                                  );
                                }}
                              >
                                {letter}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="adds">
                      <Chip>5 · Tama</Chip>
                      <Chip tone="mint">6 · stomata | stoma</Chip>
                      <Chip tone="grave">Lenient spelling ON</Chip>
                    </div>
                  </div>
                )}

                {tab === 'sheet' && (
                  <div style={{ display: 'grid', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="small">Print mode</span>
                      <div className="seg sm" role="tablist" aria-label="Printable document type" style={{ '--n': 2, '--at': printView === 'questionnaire' ? 1 : 0 } as React.CSSProperties}>
                        <span className="ind" aria-hidden="true" />
                        <button
                          type="button"
                          role="tab"
                          className="press"
                          aria-selected={printView === 'sheet'}
                          onClick={() => {
                            setPaused(true);
                            setPrintView('sheet');
                          }}
                        >
                          Answer sheet
                        </button>
                        <button
                          type="button"
                          role="tab"
                          className="press"
                          aria-selected={printView === 'questionnaire'}
                          onClick={() => {
                            setPaused(true);
                            setPrintView('questionnaire');
                          }}
                        >
                          Questionnaire
                        </button>
                      </div>
                    </div>

                    {printView === 'sheet' ? (
                      <div className="paperSheet" aria-label="Printable A4 sheet preview">
                        <div className="paperHead">
                          <span>Science 6 · 6 - Sampaguita</span>
                          <span>Code A4F29C</span>
                        </div>
                        <div className="paperMetaGrid">
                          <span>Name: _______________________</span>
                          <span>Score: ____ / 26</span>
                          <span>Section: 6 - Sampaguita</span>
                          <span>Date: Dec 15</span>
                        </div>
                        <div className="paperBubbleGrid">
                          {[1, 2, 3, 4, 5, 6].map((n) => (
                            <div className="paperItemRow" key={n}>
                              <span style={{ minWidth: 18 }}>{n}.</span>
                              {['A', 'B', 'C', 'D'].map((l, idx) => (
                                <span
                                  key={l}
                                  className={`paperBubble${(n + idx) % 4 === 1 ? ' filled' : ''}`}
                                >
                                  {l}
                                </span>
                              ))}
                            </div>
                          ))}
                        </div>
                        <div
                          style={{
                            borderTop: '1px dashed #C7BBA8',
                            paddingTop: 8,
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#6B6157',
                          }}
                        >
                          <span>7. ___________________________</span>
                          <span>20 items · A4</span>
                        </div>
                      </div>
                    ) : (
                      <div className="paperSheet" aria-label="Printable A4 questionnaire preview">
                        <div className="paperHead">
                          <span>Science 6 · Plants Quiz</span>
                          <span>Code A4F29C</span>
                        </div>
                        <div style={{ display: 'grid', gap: 10, fontSize: 12 }}>
                          <div>
                            <div style={{ fontWeight: 800 }}>
                              1. Which part of the plant absorbs water from the soil?
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', marginTop: 4, paddingLeft: 14, color: '#4A433B', fontWeight: 600 }}>
                              <span>A. Stem</span>
                              <span>B. Roots</span>
                              <span>C. Leaves</span>
                              <span>D. Flower</span>
                            </div>
                          </div>
                          <div style={{ fontWeight: 700 }}>
                            2. ______ Green plants make food using sunlight.
                          </div>
                        </div>
                        <div
                          style={{
                            borderTop: '1px dashed #C7BBA8',
                            paddingTop: 8,
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#6B6157',
                          }}
                        >
                          <span>2-column &amp; reusable booklet modes</span>
                          <span>20 items · 26 pts</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'scan' && (
                  <div className="scanSplit">
                    <div className="scanFrame">
                      <span className="scanCorner tl" aria-hidden="true" />
                      <span className="scanCorner tr" aria-hidden="true" />
                      <span className="scanCorner bl" aria-hidden="true" />
                      <span className="scanCorner br" aria-hidden="true" />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
                        <span>Andrea Santos</span>
                        <span>6 - Sampaguita</span>
                      </div>
                      <div style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                        <div>1. ● B</div>
                        <div>2. ● C</div>
                        <div>3. ● A &nbsp; (Key: D)</div>
                        <div>4. “chlorophyl”</div>
                      </div>
                      <span style={{ fontSize: 11, color: '#6B6157', fontWeight: 600 }}>
                        Photo read once · never stored
                      </span>
                    </div>

                    <div className="scanCheckPanel">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <span className="numeral" style={{ fontSize: 34, lineHeight: '36px' }}>
                          {scanScore}
                        </span>
                        <span className="small">/ 26 pts · tap mark to flip</span>
                      </div>
                      {[
                        { label: '1 · B', note: 'Matched' },
                        { label: '2 · C', note: 'Matched' },
                        { label: '3 · A', note: 'Key D' },
                        { label: '4 · chlorophyl', note: 'Close spelling' },
                      ].map((row, idx) => {
                        const ok = scanMarks[idx];
                        return (
                          <div className="scanRow" key={row.label}>
                            <div>
                              <div>{row.label}</div>
                              <div className="small">{row.note}</div>
                            </div>
                            <button
                              type="button"
                              className={`miniMarkBtn press ${ok ? 'ok' : 'no'}`}
                              aria-label={`Sample item ${idx + 1}: ${ok ? 'right' : 'wrong'}. Tap to flip.`}
                              onClick={() => {
                                setPaused(true);
                                setScanMarks((prev) =>
                                  prev.map((m, i) => (i === idx ? !m : m))
                                );
                              }}
                            >
                              <Icon name={ok ? 'check' : 'close'} size={16} strokeWidth={2.8} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {tab === 'mps' && (
                  <div style={{ display: 'grid', gap: 14 }}>
                    <div className="bento">
                      <div className="stat" style={{ padding: 16 }}>
                        <span className="numeral">21.4</span>
                        <span className="small">mean of 26 · 14 papers</span>
                      </div>
                      <div className="stat dark" style={{ padding: 16 }}>
                        <span className="numeral acc">82.3%</span>
                        <span className="small">moving towards mastery</span>
                      </div>
                    </div>
                    <div
                      style={{
                        background: 'var(--surface)',
                        borderRadius: 16,
                        padding: 14,
                        border: '1px solid var(--line)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <span className="over">Worth reteaching</span>
                        <div className="h3" style={{ marginTop: 4 }}>
                          Items 5, 8
                        </div>
                      </div>
                      <div className="adds">
                        <Chip tone="mint">CSV</Chip>
                        <Chip>Copy for Excel</Chip>
                      </div>
                    </div>
                  </div>
                )}

                <div className="deskFooter">
                  <span className="small">{activeMeta.foot}</span>
                  <span className="over">
                    {activeMeta.num} / 04
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* Chapter 01 — 3-Column Visual Triptych */}
        <section id="how-it-works" className="editorialChapter scrollReveal">
          <div className="chapterHead">
            <div>
              <p className="over">01 · Workflow</p>
              <h2 className="h2" style={{ marginTop: 8 }}>
                From key to class record in five minutes.
              </h2>
            </div>
          </div>

          <div className="triptych">
            <article className="triptychCard">
              <div className="specimenBox">
                <div style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
                  <div className="letters">
                    {['B', 'C', 'A', 'D', 'B'].map((ch, i) => (
                      <span
                        key={i}
                        className="lt on"
                        style={{
                          width: 34,
                          height: 34,
                          fontSize: 13,
                          display: 'inline-grid',
                          placeItems: 'center',
                        }}
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                  <span className="chip">Key · 20 items</span>
                </div>
              </div>
              <span className="over">01 · Paste</span>
              <h3 className="h3">Paste your key</h3>
              <p className="soft">Type letters at once. Fix a key anytime.</p>
            </article>

            <article className="triptychCard">
              <div className="specimenBox">
                <div className="scanFrame" style={{ width: '100%', maxWidth: 240 }}>
                  <span className="scanCorner tl" aria-hidden="true" />
                  <span className="scanCorner tr" aria-hidden="true" />
                  <span className="scanCorner bl" aria-hidden="true" />
                  <span className="scanCorner br" aria-hidden="true" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
                    <span>● B &nbsp; ● C &nbsp; ● A</span>
                    <span style={{ color: '#3F7A52' }}>0 stored</span>
                  </div>
                </div>
              </div>
              <span className="over">02 · Snap</span>
              <h3 className="h3">Snap each sheet</h3>
              <p className="soft">
                {HANDWRITING_READING_LIVE
                  ? 'Reads bubbles and handwriting. Photos never saved.'
                  : 'Reads shaded bubbles on your phone, even offline. Handwriting is coming soon.'}
              </p>
            </article>

            <article className="triptychCard">
              <div className="specimenBox">
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span className="numeral" style={{ fontSize: 34 }}>
                    25/26
                  </span>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <Chip tone="mint">Confirmed</Chip>
                    <Chip>Excel TSV</Chip>
                  </div>
                </div>
              </div>
              <span className="over">03 · Confirm</span>
              <h3 className="h3">Confirm &amp; export</h3>
              <p className="soft">Flip marks by hand. Copy straight to Excel.</p>
            </article>
          </div>
        </section>

        {/* Chapter 02 — 12-Column Asymmetric Bento */}
        <section id="mastery" className="editorialChapter scrollReveal">
          <div className="chapterHead">
            <div>
              <p className="over">02 · Classroom Intelligence</p>
              <h2 className="h2" style={{ marginTop: 8 }}>
                Built for Philippine class records.
              </h2>
            </div>
          </div>

          <div className="bento12">
            <article className="bentoTile dark span7">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span className="over">DepEd Mastery</span>
                <Chip tone="mint">7 mastery bands</Chip>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
                <span className="numeral" style={{ fontSize: 'clamp(44px, 5vw, 68px)', color: 'var(--accent)' }}>
                  86.4%
                </span>
                <span className="h3">Closely approximating mastery</span>
              </div>
              <div className="mpsScale" aria-hidden="true">
                <span className="mpsBand on" />
                <span className="mpsBand on" />
                <span className="mpsBand on" />
                <span className="mpsBand" />
              </div>
            </article>

            <article className="bentoTile span5">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="over">Upper / Lower 27%</span>
                <Chip tone="warn">2 to reteach</Chip>
              </div>
              <div className="miniBarList">
                {[
                  { n: '#01', p: 93, low: false, d: 'D 0.42' },
                  { n: '#04', p: 86, low: false, d: 'D 0.35' },
                  { n: '#05', p: 38, low: true, d: 'Reteach' },
                  { n: '#08', p: 29, low: true, d: 'Reteach' },
                ].map((item) => (
                  <div className="miniBarRow" key={item.n}>
                    <span>{item.n}</span>
                    <div className={`bar${item.low ? ' low' : ''}`}>
                      <i style={{ width: `${item.p}%` }} />
                    </div>
                    <span className="small" style={{ textAlign: 'right' }}>
                      {item.p}% · {item.d}
                    </span>
                  </div>
                ))}
              </div>
            </article>

            <article className="bentoTile span5">
              <span className="over">Smart marking</span>
              <h3 className="h3">Filipino words &amp; small typos handled.</h3>
              <div className="adds">
                <Chip tone="mint">tama / totoo → T</Chip>
                <Chip tone="mint">mali → F</Chip>
                <Chip tone="warn">chlorophyl ≈ chlorophyll</Chip>
                <Chip>stomata | stoma</Chip>
                <Chip tone="grave">A4 questionnaires</Chip>
                <Chip tone="grave">Works offline</Chip>
              </div>
            </article>

            <article className="bentoTile span7">
              <span className="over">Guest sandbox</span>
              <div>
                <h3 className="h2" style={{ fontSize: 'clamp(22px, 2.4vw, 32px)' }}>
                  Test with a 14-paper Science 6 quiz.
                </h3>
                <p className="soft" style={{ marginTop: 8 }}>
                  No account needed. Move your work in anytime.
                </p>
              </div>
              <div className="heroCtas">
                <Button variant="pri" onClick={handleTryGuest}>
                  Try sample class
                </Button>
                <Link to="/login" className="btn ghost press">
                  {isPreviewAuth ? 'Set up Tsek' : 'Create free account'}
                </Link>
              </div>
            </article>
          </div>
        </section>

        {/* Chapter 03 — Split Sticky FAQ */}
        <section id="faq" className="editorialChapter scrollReveal">
          <div className="faqSplit">
            <div>
              <p className="over">03 · FAQ</p>
              <h2 className="h2" style={{ marginTop: 8 }}>
                Quick answers.
              </h2>
            </div>

            <div className="faqList">
              <details className="faqItem">
                <summary>
                  Is Tsek free?
                  <Icon name="chevronRight" size={18} />
                </summary>
                <p>
                  Yes—answer keys, A4 sheets, MPS, item analysis, and CSV/Excel exports are free for
                  teachers.
                </p>
              </details>

              <details className="faqItem">
                <summary>
                  Is student data safe?
                  <Icon name="chevronRight" size={18} />
                </summary>
                <p>
                  Yes—built for RA 10173 (Philippine Data Privacy Act), with photos never stored
                  after reading.
                </p>
              </details>

              <details className="faqItem">
                <summary>
                  Does it work offline?
                  <Icon name="chevronRight" size={18} />
                </summary>
                <p>
                  Yes—keys, manual checking, results, and item analysis keep saving on your device
                  without signal.
                </p>
              </details>

              <details className="faqItem">
                <summary>
                  What if my answer key had a typo?
                  <Icon name="chevronRight" size={18} />
                </summary>
                <p>
                  Fix the key once and Tsek re-marks every saved paper while keeping marks you
                  flipped by hand.
                </p>
              </details>
            </div>
          </div>
        </section>
      </main>

      <footer className="editorialFooter">
        <div>
          <div className="footerGiant">
            <TsekWordmark height={96} showTick className="footerWordmark" />
            <span className="visually-hidden">Tsek</span>
          </div>
          <p className="soft" style={{ marginTop: 10 }}>
            Your red pen is on vacation.
          </p>
        </div>
        <div className="footerLinks">
          <Link to="/app">Open app</Link>
          <Link to="/login">Sign in</Link>
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/terms">Terms of Use</Link>
        </div>
      </footer>
    </div>
  );
}
