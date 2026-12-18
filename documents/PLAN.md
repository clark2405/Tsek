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

## 3. What makes Tsek stand out

### The main competitor: GradeChum

GradeChum (CodeChum, Cebu) is the closest Philippine product. As of Dec 2026 it has:

- **Who it's for:** schools and universities. Pricing is per student per semester,
  through a sales call or a school pilot, with no public prices.
- **Its own answer sheet:** papers must be GradeChum's printed template. It reads
  handwriting on that template, scanned by phone or scanner.
- **Question types:** multiple choice, true/false, identification, enumeration,
  problem solving, and essays graded against a rubric. Labeled diagrams and code
  on paper are in beta. Questionnaires can be uploaded as PDF.
- **After checking:** basic item analysis, tagging each question to a learning
  outcome for college accreditation (OBE), teacher override, releasing results to
  students, and student regrade requests.
- **Platform:** a web app plus a free scanner app for iPhone only, with monthly
  limits. No Android app was found.
- **Claims:** about 95% accurate, and 78% less grading time.

GradeChum is built for colleges and sold to schools. Tsek is for the individual
K–12 teacher, mostly in public schools, who checks papers alone, often on an
Android phone and on weak signal.

### Headline

> **Print the Tsek sheet, snap each paper, and it's scored on the spot, even with
> no signal. No printer? Snap any paper. Free, on any phone.**

The printed sheet is the main feature, and any paper is the option for teachers who
can't print (decided 15 Dec 2026). The landing page uses this headline only after
photo reading has been measured on real papers (Phase 3 exit). Until then it keeps
the current "coming soon" note.

### Headline features

**H1. The printed Tsek sheet, read on the phone (the main feature).** Tsek knows
where every bubble and box sits on its own sheet, so it can read it almost
perfectly, and it reads the bubbles on the phone itself: no internet, no cost per
photo, under a second a paper. GradeChum uploads every scan to its servers.

How a Tsek sheet is checked:
1. The sheet has four solid corner squares and a code strip along the bottom
   with the exam, the key's layout and the page (built 15 Dec 2026; a printed
   strip is smaller and easier to read than a QR code). The test set (A or B)
   comes with that feature.
2. The phone finds the corners and straightens the photo.
3. **Multiple choice and true/false:** Tsek measures how dark each bubble is. One
   dark bubble is the answer. Two dark bubbles, or a half-dark one (a poor
   erasure), is flagged.
4. **Written answers** (identification, enumeration, essays, the name): Tsek cuts
   out only those boxes and sends them to Claude, which costs less than the whole
   page. With no signal they wait in a queue, and the bubble scores show at once.
5. Tsek scores the paper with the existing scoring code. The teacher confirms the
   flagged answers, then saves.

**H1b. Any paper, as the option.** For teachers without a printer, students answer on
what they have: one-half crosswise, yellow pad, the back of the test. It needs
internet and costs one Claude call per paper.

How any paper is checked:
1. The whole photo goes to Claude with the exam's item list.
2. Claude finds the item numbers and reads each answer, with a confidence for each.
3. Tsek checks the reading: missing item numbers, duplicates, or more answers than
   items are flagged.
4. A review screen shows the photo beside the answers, with the unsure ones
   highlighted. The teacher confirms them, then saves.

Either way, every answer Tsek isn't sure of goes to the teacher to confirm; Tsek
never guesses silently.

**H2. DepEd paperwork, done for you.** Public school teachers submit the same
reports every quarter. Tsek fills each one in from the exams already checked:
- the **MPS report** for each section and subject (Tsek already computes MPS and
  mastery levels)
- **item analysis with the least-mastered competencies**, which needs each item
  tagged with its competency (MELC)
- the **class record**, weighted by Written Work, Performance Task and Quarterly
  Assessment with the DepEd transmutation table (DepEd Order No. 8, s. 2015)
- the **table of specifications (TOS)**, built from the competency tags and item
  counts

Each comes out ready to print, or to paste into the school's Excel template.
Confirm the exact formats with 2 or 3 teachers before building, because divisions
use different templates.

**H3. Free for one teacher, on any phone, even offline.** No license and no sales
call. It runs in the phone's browser, including Android. Work saves on the device
and syncs when there's signal. Because H1 reads bubbles on the phone, a
multiple-choice and true/false exam costs Tsek nothing to check, so it can stay
free without a limit.

**H4. Fair identification checking.** Tsek already accepts alternate answers
(`a|b`) and near spellings in lenient mode. Make it fairer:
- Filipino-aware matching: ñ/n, missing accents, common spelling variants
- near answers go to the teacher to confirm instead of getting full marks quietly
- **"Accept for everyone":** when the teacher accepts an answer once, it counts
  for every paper with the same answer, and is added to the key

**H5. Remedial quiz in one tap.** Tsek already finds the class's weakest items. One
tap turns them into a short remedial quiz or worksheet, with its own answer key,
drafted by Claude for the teacher to edit. Optionally, it lists only the students
who missed those items.

**H6. Result slips.** A printable slip for each student (score, what they missed,
the right answers), several to a page to save paper. It can also go home to
parents.

**H7. Essays graded against a rubric.** This matches GradeChum. Claude suggests
a score per rubric criterion with a reason, and the teacher confirms. Build it after
H1, because it's harder to make reliable.

### More ideas

**Setting up exams faster**
- **Snap the answer key.** Photograph the teacher's own answer key, or the test
  paper itself, and Tsek builds the items and key. It also accepts a PDF or Word
  file, since most tests are typed in Word.
- **Test sets A and B.** Teachers shuffle questions to stop copying. Tsek keeps
  each set's key, checks either set, and merges the analysis back to the original
  item order.
- **Import the class list** by pasting from the LIS / SF1 list or Excel. Tsek then
  reads the name on each paper and matches it to the list.

**Checking faster**
- **Stack mode.** Point the camera at the stack and turn pages: Tsek takes each
  photo when it finds the sheet's corners and the page is still, and scores it on
  the spot. Written answers queue until there's signal.
- **Low-data mode.** Smaller photos, and a running count of data used, for
  teachers on prepaid load.

**Better analysis**
- **Distractor analysis.** For multiple choice, show which wrong choice most
  students picked. It points to a shared misconception.
- **"Check your key" warnings.** An item where the top students did worse than the
  bottom ones (negative discrimination) usually has a wrong key. Tsek flags it,
  and fixing the key re-marks every paper.
- **Compare sections.** The same exam across a teacher's sections, side by side.
- **Progress over the year.** Each student's and section's trend across quarters,
  and mastery per competency across exams.

**Working with others**
- **Share an exam with co-teachers** of the same grade level and subject, so one
  key and one TOS serve every section, and the MPS can be combined for the
  subject coordinator.
- **Print-light answer sheets.** Several sheets per short bond paper and less ink,
  because teachers often pay for printing themselves.

**Trust**
- **"We don't keep your students' papers."** Photos are read and thrown away (§7).
  Say this on the landing page.
- **Show how accurate it is.** Publish Tsek's measured accuracy on real papers, and
  show how many answers in each batch were confirmed by the teacher.

### Priority

| When | Features |
|---|---|
| Phase 3 | H1 (Tsek sheet read on the phone), H1b (any paper), H3 (offline sync) |
| Phase 4 | H2 (DepEd reports), H4, H5, H6, stack mode, distractor analysis, "check your key" warnings, class list import |
| Phase 5 | Launch with the headline once accuracy is measured |
| Later | H7 essays, snap the answer key, test sets A/B, low-data mode, compare sections, progress over the year, sharing with co-teachers, print-light sheets |

## 4. Folder layout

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
then moves to a shared package that both apps import (see Phase 6 in §8).

## 5. Tech stack (recommended)

| Part | Choice | Why |
|---|---|---|
| Frontend | **React + TypeScript + Vite**, React Router | OweMe, the sibling app, is React Native, so the future phone app can reuse components and logic. Vite keeps builds fast and simple. |
| Styling | Plain CSS with the Tinta tokens in `tokens.css` | The design system is written as CSS variables, and there's no reason to rewrite it in Tailwind. |
| Auth and database | **Supabase** (Postgres, Auth, Storage) | Free tier, Google sign-in and email magic links included, and row-level security keeps each teacher's data private. |
| API server | **Hono on Node, TypeScript** in `backend/` | Small and fast. The Claude API key stays on the server and never reaches the browser. The phone app can call the same API later. |
| Photo reading | **Claude API, `claude-opus-5-5`**, with structured outputs (`output_config.format`) | Returns JSON that always matches the schema, so `parseJSON` guessing is no longer needed. |
| Tests | Vitest for scoring and the API, Playwright for the main flows | Scoring is the part that must never be wrong. |
| Hosting | Frontend on Cloudflare Pages or Vercel, backend on Fly.io or Render, Supabase cloud | All have free tiers. GitHub Pages keeps working for the demo until then. |

## 6. Screens to build

Every screen uses **Tinta**, the look of a checked paper: bond paper and ink,
a highlighter for the one primary action, red pen only for marks, Bricolage
Grotesque headlines with mono keys, and a Pisara (chalkboard) dark mode.
Follow §7 of
[`.claude/skills/offbrand-design/SKILL.md`](../.claude/skills/offbrand-design/SKILL.md).
(Tinta replaced the OweMe coral palette in December 2026.)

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

## 7. Backend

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
students   id, teacher_id, section_id, name, lrn                               (Phase 4, class list)
exams      id, teacher_id, title, subject, section, lenient, items jsonb,
           quarter, component (ww | pt | qa), updated_at
results    id, exam_id, teacher_id, student_id, student_name, section, rows jsonb, total, max, created_at
usage      teacher_id, month, photos_read
```

`items` and `rows` stay as JSON in the shapes the current app already uses, so
the scoring code carries over unchanged. Phase 4 adds an optional `competency`
(MELC code and text) to each item, for the least-mastered competencies and the TOS.
`quarter` and `component` place an exam in the class record.

### Photo reading

- The prompt and the JSON schema live in [`agents/sheet-reader.md`](../agents/sheet-reader.md),
  so they're reviewed like any other code.
- Two kinds of paper (§3):
  - **The Tsek sheet (H1, main):** bubbles are read on the phone, with no API
    call. Only the written boxes go to `POST /read-sheet`, as cropped images.
  - **Any paper (H1b, option):** the whole photo goes to `POST /read-sheet`, and
    Claude finds the item numbers itself.
  Each answer comes back with a confidence, and anything unclear is flagged for
  the teacher.
- Photos are resized in the browser to 1800 px, as today, sent once, and **not
  stored** by default. Not keeping students' papers is the simplest privacy promise.
- Put a monthly cap on photos per teacher (§11), and limit the request rate so
  one account can't run up the bill.
- The teacher still confirms every score before it's saved. That rule doesn't change.

## 8. Phases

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
- [x] Tables, row-level security policies and migrations, kept in
      `backend/supabase/`, with checks that run in CI
- [ ] Create the Supabase project and apply the migration (needs your account)
- [x] Sync the frontend with Supabase, keeping an offline queue for saves made
      without signal (`lib/sync.ts`: outbox on the phone, newest edit wins,
      deletes sent as blank markers); checked end to end against PostgREST
- [x] Hono API with `POST /read-sheet` and `GET /usage`, which checks the
      Supabase token and calls Claude with the `agents/` prompt
- [ ] Host the API and set its keys (needs your accounts)
- [x] Tsek sheet v2 (H1): four corner squares and a code strip (exam, key layout,
      page), drawn from one layout in `core/sheetLayout.ts` so the printer and the
      reader agree. Fits A4 and short bond; long exams run to up to 4 pages
- [x] On-phone reading (H1) in `core/omr.ts`: a small custom detector (no
      OpenCV). Finds the corners, straightens the photo, reads the strip (which
      also tells which way up the sheet is), measures each bubble, and flags
      double, light and half-erased marks. Says when a sheet is for another exam
      or was printed before the key changed. About 50 ms a photo on a laptop
- [x] Written boxes cut out and straightened, shown for the teacher to type from
      (`lib/sheetScan.ts`). Pages of a long sheet join into one paper
- [x] Run the reader in a Web Worker (`lib/omrWorker.ts`), with the Rust core
      compiled to WebAssembly (`core/`) and the TypeScript reader as fallback
- [x] Send those written-box pictures to `POST /read-sheet`, queued when offline
      (`lib/writtenReads.ts`); answers fill only rows the teacher left blank and are
      marked as Claude's suggestion
- [x] Any paper (H1b): an any-paper mode in the `agents/` prompt, with a
      confidence per answer, and checks for missing or duplicate item numbers
- [x] Confirm-unsure-answers step in the Check tab, showing the photo beside the
      answers (side by side on wide screens): "N to check", show only those, and
      "Looks right" on each
- [ ] Build a test set of real class papers (Tsek sheets with pencil, pen, poor
      erasures and poor light; one-half crosswise; yellow pad) and measure
      accuracy on each kind
- [x] Monthly photo cap and rate limiting (counted in the database, Manila months)
- [x] Tests for the API, including bad photos, Claude being busy, and the cap

**Exit:** with no signal, a teacher snaps a Tsek sheet on a phone and the bubble
score appears at once; the written answers fill in when signal returns. A paper on
one-half crosswise is read online. The saved results appear on their laptop, and
accuracy on the test set is measured and written down for each kind of paper.

### Phase 4: Headline features
- [ ] Ask 2 or 3 teachers for their division's MPS, item analysis, class record
      and TOS templates
- [x] Competency tag on each item, and quarter and component on each exam
- [x] DepEd reports (H2): MPS report, item analysis with least-mastered
      competencies, class record with the transmutation table, TOS. Print and
      copy-to-Excel for each
- [x] Fair identification checking (H4): Filipino-aware matching, near answers
      to confirm, "Accept for everyone"
- [x] Remedial quiz from the weakest items (H5), drafted by Claude and edited by
      the teacher. The Claude draft (`POST /remedial`) is not yet tried against
      the live API
- [x] Result slips (H6), several to a page
- [x] Stack mode: auto-capture when the sheet's corners are found and the page
      is still (`findSheet` in `core/omr.ts`, `lib/stackMode.ts`). Tested with a
      fake camera only; still needs a real phone
- [x] Distractor analysis and "check your key" warnings on the Analysis tab
      (`keyChecks` and `choiceStats` in `core/stats.ts`). A suggested key needs
      most of the top scorers and most of the class to agree, and a warning needs
      at least 2 more low than high scorers right, so small classes don't get
      false alarms. One tap, then a confirming tap, changes the key and re-marks
      every paper
- [x] Class list import, and matching the name on each paper to the list
- [ ] Unit tests for every report's numbers, checked against a teacher's
      hand-made report

**Exit:** a teacher checks a quarterly exam and prints the MPS report and item
analysis their school asks for without retyping anything.

### Phase 5: Polish and launch
- [ ] Settings page, exporting all data, deleting the account
- [ ] Accessibility check (WCAG 2.1 AA), keyboard use, screen readers
- [ ] Performance: landing page LCP under 2 s on a mid-range Android phone over 4G
- [ ] Error monitoring and basic analytics
- [ ] Deploy to production with a custom domain, and update the README
- [ ] Test with 2 or 3 real teachers on real papers, then fix what they hit
- [ ] Put the headline (§3) on the landing page, with the measured accuracy and
      "We don't keep your students' papers"

### Phase 6 (later): Phone app
- [ ] Expo app in `mobile/`, built on OweMe's React Native components
- [ ] Move `src/core/` to `packages/core/` so web and mobile share the same scoring
- [ ] Use the phone's camera directly, with sheet edge detection
- [ ] Calls the same backend API

### After launch
The "Later" row in §3's priority table: essays with a rubric (H7), snap the answer
key, test sets A and B, low-data mode, compare sections, progress over
the year, sharing with co-teachers, and print-light sheets.

## 9. What carries over without changes

- The scoring rules, including lenient matching and Filipino true/false words
  (tama, mali, totoo)
- The item analysis method (upper and lower 27%)
- The printable answer-sheet layout
- The motion tokens (expo-out reveals, 70 ms stagger)
- "The teacher confirms every score" as the core rule of checking

## 10. Risks

| Risk | What to do about it |
|---|---|
| Claude API cost grows with teachers | Bubbles are read on the phone for free; only written answers and any-paper photos use Claude. Monthly cap on those, usage shown in the app, and the cost per paper measured in Phase 3 before launch |
| On-phone reading fails on bad photos (shadows, folds, tilt) | Corner markers and straightening, a "retake" prompt when corners aren't found, and sending the whole sheet to Claude as a fallback |
| Student data privacy | Don't store photos, use row-level security, publish a privacy policy, let teachers delete their account |
| Weak school internet | Offline saving with a sync queue; photos wait in a queue until there's signal |
| Misread answers | Keep flagging unclear answers and the teacher review step, and build a small set of test photos to check accuracy |
| Any-paper reading is less accurate than the Tsek sheet | The Tsek sheet is the main feature; any paper is the option. Flag low-confidence answers, and only advertise "any paper" once the test set shows it works |
| DepEd report formats differ by division | Get real templates from teachers first, and offer copy-to-Excel so teachers can paste into their own template |
| GradeChum adds the same features | Stay free for single teachers, Android-friendly and offline; those are hard for a school-sales product to match |
| The rewrite drags on | Phase 1 rebuilds what already exists first; new features come only after that |

## 11. Decisions for you

1. **Who pays for photo reading?** Bubbles on the Tsek sheet are read on the phone
   and cost nothing. Written answers and any-paper photos cost money on the Claude
   API. Options: a free monthly cap on those (for example 200 papers), a cheap paid
   tier above that, or a school license. *Recommended:* keep bubble checking free
   and unlimited, start with a free cap on the rest, and measure the real cost per
   paper in Phase 3 before choosing.
2. **Guest mode.** *Recommended:* keep it. Teachers can try Tsek without an
   account, and their work moves into the account when they sign up.
3. **The Claude artifact version.** *Recommended:* keep it in `frontend/legacy/`
   until the new app does everything it does, then remove it.
4. **Domain name.** Needed before the Phase 5 launch.
5. **Remedial quizzes and essays use Claude too.** They add to the API cost, like
   photos. *Recommended:* count them against the same monthly cap.
6. **Sending result slips to parents.** Printing is safe. Sending them by link or
   Messenger shares student data outside the school. *Recommended:* print only at
   first, and add sending only once the privacy policy covers it.
