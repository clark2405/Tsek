# Morning report: Tinta screens (night of 17 Dec 2026)

Every screen in the app now uses the Tinta design, in the mixed style you
picked. Nothing broke overnight. The fixes below are small ones I found
while checking my own work.

## Where things are

- **Branch:** `claude/kind-franklin-qdmvra`, pushed.
- **Pull request:** none yet. You haven't asked for one, and `main` is
  unchanged.
- **Commits since PR #1 was merged:**
  1. `68d61a5`: landing page, exam list, wordmark, icons, colour tokens.
  2. `0763079`: app top bar, tabs, paper review, Check tab, analysis, login.
  3. `a87cdf2`: polish, the accessibility fix, the README design section.
  4. The commit that adds this report (also tightens the landing sheet).

## What changed, screen by screen

| Screen | What you'll see |
|---|---|
| Landing | Highlighter on "Tsek✓", the checked sample sheet (tap a ✓ or ✗ and the circled score follows), the dark four-step band, question types, Part I directions, Part II tiles, FAQ, the big "tsek✓na." footer |
| App top bar | One row: wordmark, sync chip, theme, sign in/out, with an ink rule under it |
| Exam list | "Papers checked" on highlighter, "exams made" on ink. Each exam is a card on a paper stack with an MPS bar. Exams with no papers yet have a dashed outline |
| Exam tabs | An answer bubble beside each tab, shaded on the open one |
| Check tab | A framing picture with highlighter corners. Secondary buttons are easier to see on white |
| Paper review | Score circled in red pen. The paper sits on a stack. The student's name is large. Flagged answers get the highlighter. Item numbers and keys are in mono |
| Results | Class MPS on the highlighter tile, mean score on ink |
| Analysis | Bars in ink, and red pen for items under half right and for tempting wrong answers. The old yellow bars barely showed on white |
| Key editor | The header wraps on phones. The paste box is in mono |
| Login | Highlighter on "on vacation.", a circled sample score, the MPS tile |
| Onboarding, Privacy, Terms, 404 | New colours and fonts. Layout unchanged |
| Icons | App icon, favicon, browser colour and manifest moved from coral to ink and highlighter |

## Checks I ran

- **Type check:** clean.
- **Tests:** 65 of 65 pass. I rewrote the landing-page tests for the new
  page: flipping item 3 on the sample sheet now changes 38 to 39.
- **Production build:** works. Prerendering works. The landing page loads
  with no console errors.
- **Accessibility:** axe (WCAG 2 A and AA) on 11 screens, light and dark.
  All clean after one fix: the circled score now reads as text, "Score:
  24/26".
- **Keyboard:** the sample-sheet marks can be flipped with Enter.
- **Reduced motion:** every animation stops. The rings and ticks still
  show, already drawn.
- **Simulated cheap phone** (4× slower CPU, slow 4G):
  - First paint about 0.75 s.
  - Largest paint about 1.5 s.
  - 357 KB transferred on the landing page.

  This is a simulation, not the real-phone measurement we planned for
  the Svelte decision.

## Fixes I made to my own work

- A ✓ or ✗ flipped on the landing sheet waited up to a second before it
  drew. It now draws at once.
- The pen strokes used a fixed dash length that could leave a gap at the
  end of a ✓ or ring. They now always draw in full.
- On wide screens the red margin line cut through headings. It now shows
  only beside the one-column app.
- The circled score had a label screen readers ignore. Fixed, as above.

## For you to look at or decide

1. **Privacy policy wording.** It says photos are "transmitted securely
   once for transcription" when photo reading is active. Bubble reading
   now happens on the phone, and only handwriting reading would send a
   photo. I didn't touch the legal text; it's your call.
2. **Old design notes.** `documents/PLAN.md` and
   `.claude/skills/offbrand-design/SKILL.md` still describe the OweMe
   coral palette. The README now describes Tinta. Should I update the
   other two?
3. **The camera mockup.** Tsek opens the phone's own camera app, so there
   is no in-app viewfinder to restyle. A custom viewfinder (highlighter
   corners, live "hold still") would be new work.
4. **Deleted files.** I deleted `public/logo.svg` and
   `public/wordmark.svg`, the old coral logos. Nothing in the repo used
   them. If something outside the repo links to them, tell me and I'll put
   Tinta versions back.
5. **Removed demo.** The landing page no longer has the four-tab Key /
   Print / Scan / MPS demo. The four-step band from your mockup replaces
   it.
6. **Headline wrapping.** On a laptop the hero headline wraps to five
   lines; the mockup had four. Smaller type would fix it but make it less
   loud. I left it as is.

## Suggested next steps

- Open a pull request to `main` when you're happy with the look. CI only
  runs on pull requests and on `main`.
- Measure on a real cheap Android phone, the step before the Svelte
  decision.
