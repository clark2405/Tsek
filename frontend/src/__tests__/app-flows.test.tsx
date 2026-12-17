import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { StartupScreen } from '../components/StartupScreen';
import { renderRoute } from '../entry-prerender';
import { toUrlPath } from '../lib/basePath';
import { GUEST_BACKUP_KEY, GUEST_LS_KEY } from '../lib/storage';
import { auto, blankItem } from '../core/scoring';

function renderAt(initialRoute: string) {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 1 & Phase 2 user flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('Phase 1: loads sample exam, creates exam, pastes key, checks paper manually, and persists to localStorage', async () => {
    const user = userEvent.setup();
    renderAt('/app');

    expect(await screen.findByText(/No exams yet\. Your red pen is on vacation\./i)).toBeInTheDocument();

    // Load sample exam
    await user.click(screen.getByRole('button', { name: /Try a sample exam/i }));
    expect(await screen.findByRole('heading', { name: /Sample: Science 6 Plants Quiz/i })).toBeInTheDocument();
    expect(screen.getByText(/class MPS/i)).toBeInTheDocument();

    // Switch to Analysis tab and verify item analysis appears
    await user.click(screen.getByRole('tab', { name: /Analysis/i }));
    expect(await screen.findByText(/Item by item/i)).toBeInTheDocument();

    // Go back to exams list and create a new exam
    await user.click(screen.getByRole('button', { name: /Exams/i }));
    await user.click(screen.getByRole('button', { name: /New exam/i }));

    const titleInput = await screen.findByPlaceholderText(/Quarter 2 Summative Test/i);
    await user.type(titleInput, 'Math Quiz 1');

    // Paste key BCAD
    const pasteInput = screen.getByLabelText(/Paste a multiple-choice or true\/false key/i);
    await user.type(pasteInput, 'BCAD');
    await user.click(screen.getByRole('button', { name: /Add these items/i }));
    expect(screen.getByText('4 items · 4 pts')).toBeInTheDocument();

    // Enable questionnaire mode, write a question + choice, and verify both print buttons exist
    expect(screen.getByRole('button', { name: /Questionnaire/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Answer sheet/i })).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Include questionnaire/i));
    await user.type(screen.getByLabelText('Question for item 1'), 'What is 2 + 2?');
    await user.type(screen.getByLabelText('Choice B for item 1'), '4');

    // Switch to Check tab and type manual answers
    await user.click(screen.getByRole('tab', { name: /^Check$/i }));
    // The Check tab explains sheet reading in plain words (no "Phase 3" jargon).
    expect(screen.getByText(/Snap each Tsek sheet/i)).toBeInTheDocument();
    expect(screen.getByText(/reads the shaded bubbles right on this device/i)).toBeInTheDocument();
    expect(screen.queryByText(/Phase 3|legacy/i)).toBeNull();
    await user.click(screen.getAllByRole('button', { name: /Type answers/i })[0]);

    const studentInput = await screen.findByPlaceholderText(/Student name/i);
    await user.type(studentInput, 'Liza Manalo');

    // Fill #1 = B (right), #2 = A (wrong, key is C), then flip #2 to right by hand
    await user.type(screen.getByLabelText('Student answer 1'), 'B');
    await user.type(screen.getByLabelText('Student answer 2'), 'A');
    const flipBtn2 = screen.getByRole('button', { name: /Item 2: wrong\. Tap to flip\./i });
    await user.click(flipBtn2);

    await user.click(screen.getByRole('button', { name: /Save 2 \/ 4/i }));

    // Persisted in guest localStorage (including questionnaire text)
    const saved = JSON.parse(window.localStorage.getItem(GUEST_LS_KEY) || '{}');
    expect(saved.exams).toHaveLength(2);
    const mathExam = saved.exams.find((e: { title: string }) => e.title === 'Math Quiz 1');
    expect(mathExam.hasQuestions).toBe(true);
    expect(mathExam.items[0].q).toBe('What is 2 + 2?');
    expect(mathExam.items[0].choices[1]).toBe('4');
    const mathRes = saved.results.find((r: { name: string }) => r.name === 'Liza Manalo');
    expect(mathRes).toBeTruthy();
    expect(mathRes.total).toBe(2);
    expect(mathRes.rows[1].over).toBe(true);
  });

  it('Phase 2: landing -> sign up -> 4-step onboarding -> empty exams list', async () => {
    const user = userEvent.setup();
    renderAt('/');

    // Landing page: the headline, the checked sample sheet, the four steps, FAQ and legal links
    expect(
      screen.getByRole('heading', { level: 1, name: /Snap the papers\. Tsek ?✓ does the checking\./i })
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /How a paper gets checked/i })).toBeInTheDocument();
    expect(screen.getByText(/Type or paste the whole key at once/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Privacy Policy/i })).toHaveAttribute('href', '/privacy');

    // The sample sheet is live: flip a mark and the circled score follows
    expect(screen.getByTestId('hero-score')).toHaveTextContent('38');
    await user.click(screen.getByRole('button', { name: /Sample item 3: wrong\. Tap to flip\./i }));
    expect(screen.getByTestId('hero-score')).toHaveTextContent('39');
    expect(screen.getByRole('button', { name: /Sample item 3: right\. Tap to flip\./i })).toBeInTheDocument();

    // Navigate to login via primary hero CTA
    const heroCtas = screen.getAllByRole('link', { name: /Start checking free/i });
    await user.click(heroCtas[0]);

    expect(await screen.findByRole('heading', { name: /Sign in to Tsek/i })).toBeInTheDocument();

    // Switch to Create account mode
    await user.click(screen.getByRole('tab', { name: /Create account/i }));
    expect(screen.getByRole('heading', { name: /Start checking free/i })).toBeInTheDocument();

    // Without Supabase keys there are no real accounts: the page says so, offers no
    // Google button, and sets Tsek up on this device instead of faking an email.
    expect(screen.getByText(/saved on this device only/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Continue with Google/i })).toBeNull();
    const emailInput = screen.getByLabelText(/Email address/i);
    await user.type(emailInput, 'reyes@deped.gov.ph');
    await user.click(screen.getByRole('button', { name: /Continue on this device/i }));

    // Onboarding step 1 of 4
    expect(await screen.findByText(/Welcome to Tsek · \(1\/4\)/i)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("Ma'am Reyes"), "Ma'am Reyes");
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 2: school & grades
    expect(screen.getByText(/Welcome to Tsek · \(2\/4\)/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Grade 6' }));
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 3: sections
    expect(screen.getByText(/Welcome to Tsek · \(3\/4\)/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/New section name/i), '6 - Sampaguita');
    await user.click(screen.getByRole('button', { name: /^Add$/i }));
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 4 -> Go to empty exams list
    expect(screen.getByText(/Welcome to Tsek · \(4\/4\)/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Go to my exams list/i }));

    expect(await screen.findByRole('heading', { name: /Your exams/i })).toBeInTheDocument();
    expect(screen.getByText(/Ma'am Reyes · Tsek/i)).toBeInTheDocument();
    expect(screen.getByText(/No exams yet\. Your red pen is on vacation\./i)).toBeInTheDocument();
    expect(screen.getByText(/^Saved on this device$/i)).toBeInTheDocument();
  });

  it('Phase 2: guest work moves into new account during onboarding', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      GUEST_LS_KEY,
      JSON.stringify({
        exams: [
          {
            id: 'e_guest_1',
            title: 'Guest Filipino Quiz',
            subject: 'Filipino 6',
            section: '6 - Rizal',
            lenient: true,
            at: 1700000000000,
            items: [{ type: 'tf', key: 'T', pts: 1, opts: 2, need: '', q: '', rubric: '' }],
          },
        ],
        results: [],
      })
    );

    renderAt('/login');
    await user.type(await screen.findByLabelText(/Email address/i), 'reyes@deped.gov.ph');
    await user.click(screen.getByRole('button', { name: /Continue on this device/i }));

    // Skip steps 1-3 to reach step 4
    expect(await screen.findByText(/Welcome to Tsek · \(1\/4\)/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Skip/i }));
    await user.click(screen.getByRole('button', { name: /Skip/i }));
    await user.click(screen.getByRole('button', { name: /Skip/i }));

    expect(screen.getByText(/Guest work found/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Go to my exams list/i }));

    expect(await screen.findByText('Guest Filipino Quiz')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem(GUEST_LS_KEY)).toBeNull();
      expect(window.localStorage.getItem(GUEST_BACKUP_KEY)).not.toBeNull();
    });
  });

  it('Analysis: spots a wrong key and fixes it, re-marking every paper', async () => {
    const user = userEvent.setup();
    const items = [
      { ...blankItem('mc'), key: 'B' }, // keyed wrong: strong students all chose C
      ...Array.from({ length: 10 }, () => ({ ...blankItem('mc'), key: 'A' })),
    ];
    const exam = { id: 'e_fix', title: 'Fix me', subject: '', section: '', lenient: false, at: 0, items };
    const results = Array.from({ length: 16 }, (_, s) => {
      const answers = [s >= 6 ? 'C' : 'B', ...Array.from({ length: 10 }, (_, j) => (s >= j + 1 ? 'A' : 'B'))];
      const rows = answers.map((ans, i) => ({ ans, earned: auto(items[i], ans, false, {}).earned, flag: '' }));
      const total = rows.reduce((t, r) => t + r.earned, 0);
      return { id: `r${s}`, examId: 'e_fix', name: `Student ${s}`, section: '', at: s, rows, total, max: 11 };
    });
    window.localStorage.setItem(GUEST_LS_KEY, JSON.stringify({ exams: [exam], results }));

    renderAt('/app/exam/e_fix?tab=analysis');
    expect(await screen.findByText(/Check your key/i)).toBeInTheDocument();
    expect(screen.getByText(/of your top scorers chose/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Make C the key/i }));
    await user.click(screen.getByRole('button', { name: /Tap again to re-mark 16 papers/i }));

    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem(GUEST_LS_KEY) || '{}');
      expect(saved.exams[0].items[0].key).toBe('C');
      // Student 15 chose C: now right on item 1, so 11 / 11.
      expect(saved.results.find((r: { id: string }) => r.id === 'r15').total).toBe(11);
    });
    expect(screen.queryByText(/Check your key/i)).toBeNull();
  });

  it('landing page says bubbles are read now and handwriting is coming soon', async () => {
    renderAt('/');
    expect(await screen.findByText(/Tsek reads shaded bubbles\. Reading handwriting is coming/i)).toBeInTheDocument();
    expect(screen.getByText(/Bubbles are read on your phone/i)).toBeInTheDocument();
    expect(screen.queryByText(/Offline queue/i)).toBeNull();
    expect(screen.queryByText(/wait in a queue/i)).toBeNull();
  });

  it('Phase 2: renders Privacy (RA 10173), Terms, and 404 pages', async () => {
    renderAt('/privacy');
    expect(screen.getByRole('heading', { name: /Privacy Policy/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Republic Act No\. 10173/i).length).toBeGreaterThan(0);
    cleanup();

    renderAt('/terms');
    expect(screen.getByRole('heading', { name: /Terms of Use/i })).toBeInTheDocument();
    expect(screen.getByText(/you are the final grader/i)).toBeInTheDocument();
    cleanup();

    renderAt('/does-not-exist');
    expect(screen.getByRole('heading', { name: /This paper slipped off the stack\./i })).toBeInTheDocument();
  });

  it('Phase 1/2: utilizes desktop two-pane split layout on /app and auto-opens newest exam', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 960px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      renderAt('/app');
      expect(await screen.findByText(/Ready for your first quiz/i)).toBeInTheDocument();
      expect(screen.getByText(/No exams yet\. Your red pen is on vacation\./i)).toBeInTheDocument();
      expect(screen.getByText(/Exams you create will appear here\./i)).toBeInTheDocument();
      cleanup();

      // With an existing exam, desktop /app auto-opens it in the right pane
      window.localStorage.setItem(
        GUEST_LS_KEY,
        JSON.stringify({
          exams: [
            {
              id: 'e_desk_1',
              title: 'Desktop Auto Exam',
              subject: 'Science 6',
              section: '6 - Sampaguita',
              lenient: true,
              at: 1700000000000,
              items: [{ type: 'mc', key: 'A', pts: 1, opts: 4, need: '', q: '', rubric: '' }],
            },
          ],
          results: [],
        })
      );
      renderAt('/app');
      expect(await screen.findByRole('heading', { name: 'Desktop Auto Exam' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /^Key$/i })).toBeInTheDocument();
      expect(screen.queryByText(/Pick an exam/i)).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it.each(['/', '/tsek'])(
    'Phase 2: hydrates prerendered / and /login under base path %s without hydration warnings',
    async (basename) => {
    for (const route of ['/', '/login']) {
      window.history.pushState({}, '', toUrlPath(route, basename));
      const { html } = renderRoute(route, basename);
      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.appendChild(container);

      // Prerendered links must carry the base path, or they break on GitHub Pages.
      // (/login prerenders as the startup screen, so only the landing page has links.)
      if (route === '/') {
        const privacyHref = basename === '/' ? '/privacy' : `${basename}/privacy`;
        expect(container.querySelector(`a[href="${privacyHref}"]`)).not.toBeNull();
        if (basename !== '/') {
          expect(container.querySelector('a[href="/privacy"]')).toBeNull();
        }
      }

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let root: ReturnType<typeof hydrateRoot> | null = null;
      try {
        await act(async () => {
          root = hydrateRoot(
            container,
            <React.StrictMode>
              <BrowserRouter basename={basename}>
                <App />
              </BrowserRouter>
            </React.StrictMode>
          );
        });
        const hydrationErrors = errorSpy.mock.calls.filter((args) =>
          String(args[0] || '').toLowerCase().includes('hydrat')
        );
        expect(hydrationErrors).toEqual([]);
      } finally {
        await act(async () => {
          root?.unmount();
        });
        errorSpy.mockRestore();
        container.remove();
      }
    }
    window.history.pushState({}, '', '/');
    }
  );

  it('Phase 2: toggles light and dark theme and reverts cleanly to system preference', async () => {
    const user = userEvent.setup();
    renderAt('/');

    const toggle = screen.getByRole('button', { name: /Switch to/i });
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    expect(meta?.content).toBe('light dark');

    // System mock defaults to light, so first click overrides to dark
    await user.click(toggle);
    expect(meta?.content).toBe('dark');
    expect(window.localStorage.getItem('color-scheme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Second click returns to light (matches system -> removes stored override)
    await user.click(toggle);
    expect(meta?.content).toBe('light dark');
    expect(window.localStorage.getItem('color-scheme')).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('Brand: renders the Tsek wordmark on the landing page and the mark on the startup screen', () => {
    const { container } = renderAt('/');
    const brandLink = screen.getByRole('link', { name: 'Tsek home' });
    const wordmark = brandLink.querySelector('.brandWordmark');
    expect(wordmark).toHaveTextContent('tsek✓');
    expect(wordmark?.querySelector('.tick')).toHaveTextContent('✓');
    expect(container.querySelector('.footerGiant')).toHaveTextContent('tsek✓na.');

    cleanup();
    const { container: startupContainer } = render(<StartupScreen />);
    expect(screen.getByRole('status', { name: 'Starting Tsek' })).toBeInTheDocument();
    expect(startupContainer.querySelector('svg.brandMarkSvg path.startupPath')).not.toBeNull();
    expect(startupContainer.querySelector('.brandWordmark')).not.toBeNull();
    expect(screen.getByText(/Checking session/i)).toBeInTheDocument();
  });
});
