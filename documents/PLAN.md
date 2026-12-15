# Tsek web app plan

Status: draft, 15 Dec 2026
Scope: the web version. A phone app comes later and is planned for, not built.

## 1. Where Tsek is today

Tsek is one 68 KB file, [`frontend/index.html`](../frontend/index.html). All of its
HTML, CSS and JavaScript live in that file. It works well as a demo, but it has
limits:

| Area | Today | Problem for a real web app |
|---|---|---|
| Photo reading | `claude.use('sample')`, which only works inside a Claude artifact | The public site can't read photos, and that is Tsek's main feature |
| Accounts and saving | Claude artifact `db` and `user`, or the browser's `localStorage` | On the public site there are no accounts, and a teacher's work is lost if they clear the browser |
| Screens | The exam list and the exam (Key, Check, Results, Analysis) | No landing page, sign-in, onboarding, settings, or legal pages |
| Code | One file built from template strings, with no tests | Hard to grow, and a scoring bug could go unnoticed |

The scoring, item analysis, answer-sheet layout and design system all work and
should carry over unchanged. This plan wraps them in a real app; it does not
replace them.

## 2. Goal

A teacher can find Tsek on the web, understand it in seconds, sign up, get
through a short onboarding, and check a class's papers from photos. Their work
is saved to their account and they can reach it from any device.

**Done means:** a new teacher goes from the landing page to a saved, photo-checked
paper in under 5 minutes, on a phone and on a laptop.

## 3. Folder layout

```
Tsek/
├── frontend/     The web app the teacher uses (landing, onboarding, the app itself)
├── backend/      The API server: accounts, saved data, photo reading through Claude
├── agents/       The prompts and output formats Tsek sends to Claude
├── documents/    Plans, decisions, design notes (this file)
├── .claude/      Claude Code skills for this repo (has to stay at the root)
├── README.md
└── LICENSE
```

When the phone app starts, it gets its own `mobile/` folder. The scoring code
then moves to a shared package that both apps import (see §9).

## 4. Tech stack (recommended)

| Part | Choice | Why |
|---|---|---|
| Frontend | **React + TypeScript + Vite**, React Router | OweMe, the sibling app, is React Native, so the future phone app can reuse components and logic. Vite keeps builds fast and simple. |
| Styling | Plain CSS with the existing tokens moved to `tokens.css` | The OweMe design system is already written as CSS variables, and there's no reason to rewrite it in Tailwind. |
| Auth and database | **Supabase** (Postgres, Auth, Storage) | Free tier, Google sign-in and email magic links included, and row-level security keeps each teacher's data private. |
| API server | **Hono on Node, TypeScript** in `backend/` | Small and fast. The Claude API key stays on the server and never reaches the browser. The phone app can call the same API later. |
| Photo reading | **Claude API, `claude-opus-5-5`**, with structured outputs (`output_config.format`) | Returns JSON that always matches the schema, so `parseJSON` guessing is no longer needed. |
| Tests | Vitest for scoring and the API, Playwright for the main flows | Scoring is the part that must never be wrong. |
| Hosting | Frontend on Cloudflare Pages or Vercel, backend on Fly.io or Render, Supabase cloud | All have free tiers. GitHub Pages keeps working for the demo until then. |

## 5. Screens to build

Every screen uses the OweMe design system: the warm off-white base, one coral
accent, tonal chips, the expo-out reveals, and one ambient layer. Follow
[`.claude/skills/offbrand-design/SKILL.md`](../.claude/skills/offbrand-design/SKILL.md).

### Public (no account needed)

1. **Landing page `/`**
   - Hero that shows the core loop in motion: answer key → printed sheet →
     photo → score. One primary button, "Start checking free".
   - How it works: 3 steps.
   - Features: question types, item analysis, DepEd mastery levels, CSV export.
   - "Try it without signing up" opens the sample exam in guest mode.
   - FAQ (Is it free? Is student data safe? Does it work offline?) and a footer.
2. **Privacy `/privacy` and Terms `/terms`.** Required because Tsek stores
   student names and scores. Write them to the Philippine Data Privacy Act of 2012.
3. **404 page**, in the same style.

### Getting in

4. **Startup / loading screen.** Shown while the app restores the session: the
   Tsek mark with a short check-mark draw animation. It must disappear as soon as
   the session is ready, never on a fixed timer, and should rarely be seen for
   more than about 600 ms.
5. **Sign in / Sign up `/login`.** Google sign-in and an email magic link (no
   passwords). One screen with two modes.
6. **Onboarding `/welcome`.** Shown once, 4 short steps, each skippable:
   1. Your name and what students call you ("Ma'am Reyes").
   2. School and grade levels taught.
   3. Your sections (for example "6 - Sampaguita"), used to pre-fill exams.
   4. "Make your first exam" or "Explore a sample exam first".

   If the teacher used guest mode first, offer to move that work into the new
   account. The current `import` flow already does this.

### The app (signed in)

7. **Exams list `/app`.** Today's home screen.
8. **Exam `/app/exam/:id`** with the Key, Check, Results and Analysis tabs, as today.
9. **Settings `/app/settings`.** Profile, sections, theme (light/dark/system),
   export all data, delete account.

### States every screen needs

Loading, empty, error and offline. When the network drops, show
"Saved on this device, will sync" and sync later, so a teacher in a classroom
with weak signal never loses a paper.

## 6. Backend

### API (all routes need a signed-in teacher unless marked otherwise)

| Route | What it does |
|---|---|
| `GET /health` | Uptime check (no sign-in needed) |
| `POST /read-sheet` | Takes an exam's item list and one photo, calls Claude, returns the transcribed answers |
| `GET /usage` | How many photos the teacher has left this month |

Exams and results are read and written straight from the frontend to Supabase,
protected by row-level security. Only the photo reading goes through the API,
because it needs the secret Claude key.

### Data model (Postgres)

```
teachers   id (= auth user), name, display_name, school, grade_levels[], created_at
sections   id, teacher_id, name
exams      id, teacher_id, title, subject, section, lenient, items jsonb, updated_at
results    id, exam_id, teacher_id, student_name, section, rows jsonb, total, max, created_at
usage      teacher_id, month, photos_read
```

`items` and `rows` stay as JSON in the shapes the current app already uses, so
the scoring code carries over unchanged.

### Photo reading

- The prompt and the JSON schema live in [`agents/sheet-reader.md`](../agents/sheet-reader.md),
  so they're reviewed like any other code.
- Photos are resized in the browser to 1800 px, as today, sent once, and **not
  stored** by default. Not keeping students' papers is the simplest privacy promise.
- Put a monthly cap on photos per teacher (§10), and limit the request rate so
  one account can't run up the bill.
- The teacher still confirms every score before it's saved. That rule doesn't change.

## 7. Phases

Each phase ends with something that works and can be shown.

### Phase 0: Organize the repo ✅
- [x] Create the `frontend/`, `backend/`, `agents/` and `documents/` folders
- [x] Move the app into `frontend/`, and add a Pages workflow so the demo stays up
- [x] Write down the photo-reading prompt in `agents/`
- [x] Write this plan

### Phase 1: Frontend foundation ✅
- [x] Set up Vite + React + TypeScript in `frontend/`. Keep the old single file
      as `frontend/legacy/index.html` until the new app does everything it does.
- [x] Move the design tokens to `src/styles/tokens.css`, and the shared pieces
      (chip, stat tile, list row, FAB, toast, reveal) to components
- [x] Move the scoring code (`norm`, `auto`, `rescore`, `summary`, `itemStats`,
      `sheetHTML`) to `src/core/` as plain TypeScript with no browser code
- [x] Write unit tests for the scoring code: every question type, lenient
      spelling, enumeration, re-marking that keeps hand-changed marks, MPS and
      mastery levels, and difficulty and discrimination indexes
- [x] Rebuild the exam list and exam screens on the router, saving to
      localStorage (guest mode)

**Exit:** the new app does everything the old file does, offline, and the tests pass.

### Phase 2: Landing, startup and onboarding ✅
- [x] Landing page, prerendered so it loads fast and search engines can read it
- [x] Startup / loading screen
- [x] Sign-in screen (built against Supabase Auth)
- [x] 4-step onboarding, and moving guest work into the new account
- [x] Privacy, Terms, 404

**Exit:** a new visitor goes from the landing page through sign-up and onboarding
to an empty exams list.

### Phase 3: Backend
- [ ] Set up the Supabase project: tables, row-level security policies and
      migrations, kept in `backend/supabase/`
- [ ] Switch the frontend from localStorage to Supabase, keeping an offline
      queue for saves made without signal
- [ ] Hono API with `POST /read-sheet` and `GET /usage`, which checks the
      Supabase token and calls Claude with the `agents/` prompt
- [ ] Monthly photo cap and rate limiting
- [ ] Tests for the API, including bad photos, Claude being busy, and the cap

**Exit:** a signed-in teacher photographs a real sheet on a phone, the answers
come back, and the saved result appears on their laptop.

### Phase 4: Polish and launch
- [ ] Settings page, exporting all data, deleting the account
- [ ] Accessibility check (WCAG 2.1 AA), keyboard use, screen readers
- [ ] Performance: landing page LCP under 2 s on a mid-range Android phone over 4G
- [ ] Error monitoring and basic analytics
- [ ] Deploy to production with a custom domain, and update the README
- [ ] Test with 2 or 3 real teachers on real papers, then fix what they hit

### Phase 5 (later): Phone app
- [ ] Expo app in `mobile/`, built on OweMe's React Native components
- [ ] Move `src/core/` to `packages/core/` so web and mobile share the same scoring
- [ ] Use the phone's camera directly, with sheet edge detection
- [ ] Calls the same backend API

## 8. What carries over without changes

- The scoring rules, including lenient matching and Filipino true/false words
  (tama, mali, totoo)
- The item analysis method (upper and lower 27%)
- The printable answer-sheet layout
- The OweMe design system and motion tokens
- "The teacher confirms every score" as the core rule of checking

## 9. Risks

| Risk | What to do about it |
|---|---|
| Claude API cost grows with teachers | Monthly photo cap, show usage in the app, and measure the cost per photo in Phase 3 before launch |
| Student data privacy | Don't store photos, use row-level security, publish a privacy policy, let teachers delete their account |
| Weak school internet | Offline saving with a sync queue; photos wait in a queue until there's signal |
| Misread answers | Keep flagging unclear answers and the teacher review step, and build a small set of test photos to check accuracy |
| The rewrite drags on | Phase 1 rebuilds what already exists first; new features come only after that |

## 10. Decisions for you

1. **Who pays for photo reading?** Tsek is free, but every photo costs money on
   the Claude API. Options: a free monthly cap (for example 200 photos), a cheap
   paid tier above that, or a school license. *Recommended:* start with a free cap
   and measure the real cost per photo in Phase 3 before choosing.
2. **Guest mode.** *Recommended:* keep it. Teachers can try Tsek without an
   account, and their work moves into the account when they sign up.
3. **The Claude artifact version.** *Recommended:* keep it in `frontend/legacy/`
   until the new app does everything it does, then remove it.
4. **Domain name.** Needed before the Phase 4 launch.
