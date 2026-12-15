# Tsek ✓

A free exam checker for teachers, inspired by [GradeChum](https://chum-app.pages.dev/).

Make an answer key, print the answer sheet Tsek generates, then photograph each
student's paper. Claude reads the answers, Tsek marks them against the key, and
the teacher confirms every score before it is saved.

**Try it:** [clark2405.github.io/Tsek](https://clark2405.github.io/Tsek/). The
public demo has no photo reading and saves only in your browser. For the full
version, open Tsek as a Claude artifact (see below).

## Features

- **Answer keys:** multiple choice, true/false, identification (alternate
  answers with `|`), enumeration ("give any 3 of these"), and essays with a
  rubric. Paste a whole key at once, like `BCADB ACDBA`.
- **Printable answer sheet:** an A4 sheet with bubbles, lines and essay boxes.
- **Photo checking:** Claude transcribes each sheet. Unclear answers, near-miss
  spellings and AI-suggested essay scores are highlighted for review, and any
  mark can be flipped by hand.
- **Re-marking:** fix a wrong key and every saved paper is re-marked. Marks you
  changed by hand are kept.
- **Results:** mean, SD, highest/lowest, class MPS with DepEd mastery level,
  CSV download, copy-to-Excel.
- **Item analysis:** difficulty index, discrimination index (upper/lower 27%),
  choice counts, and the least-mastered items to reteach.

## How it runs

The web app in [`frontend/`](frontend/) is built with Vite, React, and TypeScript,
with static prerendering for `/`, `/login`, `/privacy`, `/terms`, and `/404`.
Guest mode works offline in the browser (`localStorage`), and sign-in / onboarding
integrate with Supabase Auth (with a local preview fallback when `.env` keys are unset).

Photo reading isn't in the web app yet: it arrives with the backend in Phase 3.
Until then, teachers type answers in. Without Supabase keys (as on the GitHub
Pages demo) there are no real accounts, and everything is saved in that browser only.

The original single-file [Claude artifact](https://claude.ai) build is preserved at
[`frontend/legacy/index.html`](frontend/legacy/index.html). Inside Claude it uses:

| Capability  | Used for                                                  |
|-------------|-----------------------------------------------------------|
| `db` + `user` | Exams and results, stored privately per teacher         |
| `sample`    | Reading answer-sheet photos (and suggesting essay scores) |
| `downloads` | Answer sheets and CSV exports                             |

## Layout

Phone: a single column, like OweMe. Laptop (960px and up): the exam list stays
on the left and the open exam fills the right. When checking a photographed
paper, the photo sits beside the answers so they can be compared line by line.

## Design

Tsek is a sibling of [OweMe](https://github.com/clark2405/OweME) and reuses
its design system: the warm off-white palette with one coral accent, tonal
chips, bento stat tiles, slim list rows, the floating action button, and
OweMe's motion tokens. See [`.claude/skills/offbrand-design/SKILL.md`](.claude/skills/offbrand-design/SKILL.md).
§7 maps every Tsek component to the OweMe file it comes from.

## Project layout

| Folder | What's in it |
|---|---|
| [`frontend/`](frontend/) | The web app the teacher uses |
| [`backend/`](backend/) | API server and database (planned) |
| [`agents/`](agents/) | The prompts Tsek sends to Claude |
| [`documents/`](documents/) | Plans and design notes. Start with [`PLAN.md`](documents/PLAN.md) |

## Develop

From the repository root:

```sh
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit, flow, and SSR hydration tests
npm run build    # Typecheck, build client + SSR bundles, and prerender static routes
```

See [`documents/PLAN.md`](documents/PLAN.md) for the roadmap.
