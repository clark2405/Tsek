import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { renderRoute } from '../entry-prerender';
import { toUrlPath } from '../lib/basePath';
import { GUEST_BACKUP_KEY, GUEST_LS_KEY } from '../lib/storage';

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
    // Without photo reading, the Check tab says so in plain words (no "Phase 3" jargon).
    expect(screen.getByText(/Photo checking is coming soon/i)).toBeInTheDocument();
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

    // Landing page renders visual hero, interactive 4-step desk, FAQ, and legal links
    expect(
      screen.getByRole('heading', { name: /Paper exams, checked in one snap\./i })
    ).toBeInTheDocument();
    const printTab = screen.getByRole('tab', { name: /02.*Print/i });
    await user.click(printTab);
    expect(screen.getByLabelText(/Printable A4 questionnaire preview/i)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /^Answer sheet$/i }));
    expect(screen.getByLabelText(/Printable A4 sheet preview/i)).toBeInTheDocument();

    // Interactive hero desk: switch to 03 Scan and flip a mark live
    await user.click(screen.getByRole('tab', { name: /03.*Scan/i }));
    expect(screen.getByText('25')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sample item 3: wrong\. Tap to flip\./i }));
    expect(screen.getByText('26')).toBeInTheDocument();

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

  it('Phase 2: landing page says photo checking is coming soon while it is off', async () => {
    renderAt('/');
    expect(await screen.findByText(/For now, type each paper’s answers/i)).toBeInTheDocument();
    expect(screen.getByText(/Coming soon: reads bubbles and handwriting/i)).toBeInTheDocument();
    expect(screen.queryByText(/Offline queue/i)).toBeNull();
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
});
