import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TsekWordmark } from '../components/Brand';
import { PenRing } from '../components/PenMarks';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/Icon';
import { Reveal, useNavAnim } from '../components/Reveal';
import { SegmentedToggle } from '../components/SegmentedToggle';
import { StartupScreen } from '../components/StartupScreen';
import { ThemeToggle } from '../components/ThemeToggle';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';
import { useFormValidation } from '../lib/formValidation';

type AuthMode = 'signin' | 'signup';

export function LoginPage() {
  const {
    status,
    profile,
    isPreviewAuth,
    signInWithGoogle,
    sendMagicLink,
    completePreviewMagicLink,
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const navAnim = useNavAnim('login');

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  useFormValidation(formRef);

  useEffect(() => {
    if (status === 'authenticated') {
      navigate(profile?.onboardingCompleted ? '/app' : '/welcome', { replace: true });
    }
  }, [status, profile?.onboardingCompleted, navigate]);

  if (status === 'loading') {
    return <StartupScreen />;
  }

  const handleGoogle = async () => {
    setBusy(true);
    setErrorMsg('');
    const res = await signInWithGoogle();
    setBusy(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    showToast('Signed in with Google');
  };

  const handleMagicLinkSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(':invalid');
      firstInvalid?.focus();
      return;
    }
    const clean = email.trim();
    if (isPreviewAuth) {
      // No accounts yet: set Tsek up on this device without pretending an email was sent.
      completePreviewMagicLink(clean);
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const res = await sendMagicLink(clean);
    setBusy(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setSentEmail(clean);
    showToast('Magic link sent');
  };

  return (
    <div className={`entryShell${navAnim ? ' anim' : ''}`}>
      <aside className="entryShowcase" aria-label="Product preview">
        <Link to="/" className="brandMark" aria-label="Tsek home">
          <TsekWordmark height={23} />
        </Link>
        <p className="heroTitle" style={{ fontSize: 'clamp(40px, 4.4vw, 64px)' }}>
          Your red pen is <span className="hl">on vacation.</span>
        </p>
        <p className="heroLead">
          {isPreviewAuth
            ? 'Answer keys, printable A4 sheets, and DepEd MPS, all in one place.'
            : 'Answer keys, printable A4 sheets, and DepEd MPS—synced across your phone and laptop.'}
        </p>

        <div className="card showPaper" style={{ maxWidth: 440, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <div className="over">Sample paper</div>
              <div className="h3" style={{ marginTop: 4 }}>
                Andrea Santos · 6 - Sampaguita
              </div>
            </div>
            <Chip tone="mint">96.2%</Chip>
          </div>
          <div className="bento">
            <div className="total">
              <PenRing />
              <span className="visually-hidden">Confirmed score: </span>
              <span className="hand">
                <span className="numeral">25</span>
                <span className="of">/26</span>
              </span>
            </div>
            <div className="stat hi" style={{ padding: 14 }}>
              <span className="numeral" style={{ fontSize: 34, lineHeight: '36px' }}>
                86.4%
              </span>
              <span className="small">class MPS</span>
            </div>
          </div>
        </div>

        <div className="adds">
          <Chip tone="mint">Free for teachers</Chip>
          <Chip>Works offline</Chip>
          <Chip tone="grave">RA 10173 private</Chip>
        </div>
      </aside>

      <main className="entryFormPane">
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Link to="/" className="back press">
              <Icon name="chevronLeft" size={20} />
              Back to Tsek
            </Link>
            <ThemeToggle />
          </div>
          <Reveal as="p" index={0} className="over">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </Reveal>
          <Reveal index={1} clip className="headRow">
            <h1 className="title">
              {mode === 'signin' ? 'Sign in to Tsek' : 'Start checking free'}
            </h1>
          </Reveal>
          <p className="soft">
            {isPreviewAuth
              ? 'Accounts aren’t switched on yet. You can set up Tsek now, but your work is saved on this device only, so clearing your browser deletes it.'
              : 'Google or one-tap email link. No passwords.'}
          </p>
        </div>

        <Reveal index={2}>
          <SegmentedToggle<AuthMode>
            ariaLabel="Authentication mode"
            value={mode}
            onChange={(next) => {
              setMode(next);
              setErrorMsg('');
            }}
            options={[
              { value: 'signin', label: 'Sign in' },
              { value: 'signup', label: 'Create account' },
            ]}
          />
        </Reveal>

        {sentEmail ? (
          <Reveal index={3} className="card">
            <span className="over">Check your inbox</span>
            <h2 className="h3">Link sent to {sentEmail}</h2>
            <p className="soft">
              Open the link to finish {mode === 'signin' ? 'signing in' : 'creating your account'}.
            </p>
            <Button
              variant="ghost"
              onClick={() => setSentEmail(null)}
            >
              Use a different email
            </Button>
          </Reveal>
        ) : (
          <Reveal index={3} className="card">
            {!isPreviewAuth && (
              <>
                <Button variant="ghost" full disabled={busy} onClick={handleGoogle}>
                  <Icon name="user" size={18} />
                  Continue with Google
                </Button>

                <div className="divider">or email me a link</div>
              </>
            )}

            <form ref={formRef} onSubmit={handleMagicLinkSubmit} noValidate style={{ display: 'grid', gap: 14 }}>
              <label className="field" htmlFor="login-email">
                <span className="fieldLabel">Email address</span>
                <span id="login-email-hint" className="small">
                  Format: teacher@school.edu.ph
                </span>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="in"
                  placeholder="maam.reyes@deped.gov.ph"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby="login-email-hint"
                  data-error="login-email-error"
                />
                <div id="login-email-error" className="error-msg">
                  <span role="img" aria-label="Error">
                    !
                  </span>
                  Enter a valid email address like teacher@school.edu.ph.
                </div>
              </label>

              {errorMsg && (
                <p className="small" style={{ color: 'var(--danger)' }} role="alert">
                  {errorMsg}
                </p>
              )}

              <Button type="submit" variant="pri" full disabled={busy}>
                {isPreviewAuth
                  ? 'Continue on this device'
                  : busy
                  ? 'Sending link…'
                  : mode === 'signin'
                    ? 'Send sign-in link'
                    : 'Create account with email'}
              </Button>
            </form>
          </Reveal>
        )}

        <p className="small" style={{ textAlign: 'center' }}>
          <Link to="/app">Continue as guest</Link> · <Link to="/privacy">Privacy</Link> ·{' '}
          <Link to="/terms">Terms</Link>
        </p>
      </main>
    </div>
  );
}

export function AuthCallbackPage() {
  const { status, profile } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (status === 'authenticated') {
      navigate(profile?.onboardingCompleted ? '/app' : '/welcome', { replace: true });
    } else if (status === 'guest') {
      navigate('/login', { replace: true });
    }
  }, [status, profile?.onboardingCompleted, navigate]);

  return <StartupScreen />;
}
