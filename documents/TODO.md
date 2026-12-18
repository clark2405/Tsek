# What's left for you to do

Last updated 2026-12-18. Phases 1 to 4 are built (see [`PLAN.md`](PLAN.md)).
What's left needs your accounts, your Mac, a real phone or real teachers.
Do the steps roughly in this order: each one unlocks the next.

**Keys.** Two keys must never go into the frontend, a `VITE_` variable, a
GitHub repository variable or a commit: the **Supabase service role key** and
the **Claude API key**. They only go on the API host. The frontend build
refuses to start if a service role key is put in `VITE_SUPABASE_ANON_KEY`.

---

## 1. Merge the work into `main`

- [ ] The work since PR #1 (17 commits: Tinta screens, Phase 3 and Phase 4) is
      only on the branch `claude/kind-franklin-qdmvra`. GitHub Pages builds from
      `main`, so the live site still shows the old version. Open a pull request
      from that branch to `main` (or ask Claude to open one), let CI pass, then
      merge it.

## 2. Set up your Mac

- [ ] Install Node 22 (`brew install node@22`, or from nodejs.org).
- [ ] Install Rust from https://rustup.rs, then
      `rustup target add wasm32-unknown-unknown`. Without Rust the app still runs,
      using the TypeScript reader in place of the Rust one.
- [ ] Clone the repo and run the app:
      ```
      git clone https://github.com/clark2405/Tsek.git && cd Tsek/frontend
      npm ci
      npm run build:wasm   # the Rust reader
      npm run dev          # http://localhost:5173
      npm test             # the frontend tests
      ```
- [ ] Optional, to run the database checks: `brew install postgresql@16`, start
      it, then `PGHOST=localhost PGPORT=5432 PGUSER=$(whoami) bash backend/supabase/tests/run.sh`.
      CI already runs these checks on every pull request.

## 3. Create the Supabase project

- [ ] Create a project at https://supabase.com. Pick the Singapore region; it's
      the closest to the Philippines.
- [ ] Apply the database setup. Either `supabase db push` with the Supabase CLI
      linked to the project, or paste
      `backend/supabase/migrations/20261218000000_tsek_schema.sql` into the SQL
      editor and run it.
- [ ] Authentication → URL Configuration:
  - Site URL: `https://clark2405.github.io/Tsek/`
  - Redirect URLs: `https://clark2405.github.io/Tsek/auth/callback` and
    `http://localhost:5173/auth/callback`
- [ ] Authentication → Providers: keep Email on (the sign-in link). Google
      sign-in is optional; it needs an OAuth client from Google Cloud Console.
- [ ] Database → Cron: run `select tsek_purge_tombstones();` once a day. It
      clears deleted items older than 30 days.
- [ ] Copy from Settings → API: the **project URL**, the **anon (public) key**,
      and the **service role key**. The service role key goes on the API host
      only (step 4).
- [ ] Try it locally: put the URL and anon key in `frontend/.env.local` as
      `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, run `npm run dev`, sign
      in with your email, make an exam, and check it appears in the `exams` table.

## 4. Host the API (`backend/`)

- [ ] Get a Claude API key at https://console.anthropic.com. Set a monthly
      spending limit there while you test.
- [ ] Pick a Node 22 host: Render, Railway and Fly.io all work. Run **one**
      instance only, because the rate limit is kept in memory.
      - Build command: `npm ci && npm run build` (in `backend/`)
      - Start command: `npm start`
      - Health check: `GET /health`
- [ ] Set these on the host. They're also listed in `backend/.env.example`.
      ```
      ANTHROPIC_API_KEY=...            # secret
      SUPABASE_URL=https://<project>.supabase.co
      SUPABASE_SERVICE_ROLE_KEY=...    # secret
      ALLOWED_ORIGINS=https://clark2405.github.io,http://localhost:5173
      PHOTO_CAP=200
      PORT=8787                        # or whatever port the host gives
      ```
- [ ] Check that `https://<your-api>/health` answers `{"ok":true}`.
- [ ] Locally: add `VITE_API_URL=https://<your-api>` to `frontend/.env.local`.
      Signed in, check a Tsek sheet with written answers. They should fill in
      by themselves, marked as Claude's suggestion.

## 5. Switch it on for the live site

- [ ] GitHub repo → Settings → Pages → Source: **GitHub Actions** (if it isn't already).
- [ ] GitHub repo → Settings → Secrets and variables → Actions → **Variables**
      (not Secrets). Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
      `VITE_API_URL`. These values are public; no secret key goes here.
- [ ] Run the "Deploy frontend to Pages" workflow (Actions tab → Run workflow),
      or push to `main`. Sign-in and handwriting reading then switch on, and the
      privacy page wording updates by itself.

## 6. Decide who pays for photo reading

- [ ] Reading written answers, other paper and remedial drafts calls Claude, and
      that costs money per photo. Decide: you pay, a school or division pays, a
      sponsor, or a paid tier later.
- [ ] Once you've read some real papers, look at the cost per photo in the
      Claude Console's usage page, then set `PHOTO_CAP` (photos per teacher per
      month, now 200) to fit your budget.
- [ ] Bubbles on Tsek sheets are read on the phone and cost nothing, whatever
      you decide.

## 7. Try everything on a real phone

Use a mid-range Android phone if you can; most teachers have one.

- [ ] **Stack mode:** lay sheets down one after another in classroom light. Does
      it take each one once? Does a shaky hand or a shadow stop it? So far it has
      only been tried with a fake camera.
- [ ] **Snap a sheet:** check the bubble reading on papers shaded in pencil and
      in pen, and with erasures. Add `?engine=compare` to the address once to log
      the Rust and TypeScript readers side by side (`?engine=rust` goes back).
- [ ] **Offline:** airplane mode, check a sheet, save. Turn signal back on and
      check that the written answers fill in and the results show on your laptop.
- [ ] **Two devices:** sign in on the phone and the Mac. Edit on one and check
      that it shows on the other.
- [ ] **Other paper:** a one-half crosswise quiz and a yellow pad answer sheet.
- [ ] **Printing:** print answer sheets, result slips and a DepEd report on A4
      and on short bond.
- [ ] **Copy for Excel:** paste a report into Excel and into Google Sheets.
- [ ] **Remedial draft:** on the Analysis tab, "Draft new questions with Claude"
      (needs step 4). Check the questions make sense for the grade.

## 8. Real papers and real teachers

- [ ] Build a test set of real class papers: Tsek sheets with pencil, pen, poor
      erasures and poor light; one-half crosswise; yellow pad. Measure how many
      answers come out right for each kind, and write the numbers in `PLAN.md`.
- [ ] Ask 2 or 3 teachers for their division's MPS, item analysis, class record
      and TOS templates. Compare them with Tsek's reports and note what's
      different. Their divisions may want other columns or a different order.
- [ ] Check one report's numbers against a teacher's own hand-made report.

## 9. Phase 5: polish and launch (from `PLAN.md`)

- [ ] Settings page: export all data, delete the account
- [ ] Accessibility check with a real screen reader (TalkBack on Android,
      VoiceOver on the Mac). The automated checks already pass.
- [ ] Landing page loads in under 2 s on a mid-range Android phone over 4G
- [ ] Error monitoring and basic analytics
- [ ] A custom domain. When it changes, update the Supabase redirect URLs
      (step 3) and `ALLOWED_ORIGINS` (step 4)
- [ ] Test with 2 or 3 real teachers on real papers, then fix what they hit
- [ ] Put the headline on the landing page, with the measured accuracy and
      "We don't keep your students' papers"
