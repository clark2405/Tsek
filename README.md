# Tsek ✓

A free exam checker for teachers, inspired by [GradeChum](https://chum-app.pages.dev/).

Make an answer key, print the answer sheet Tsek generates, then photograph each
student's paper. Tsek reads the shaded bubbles on the device, marks them against
the key, and the teacher confirms every score before it is saved.

**Try it:** [clark2405.github.io/Tsek](https://clark2405.github.io/Tsek/). The
public demo reads bubbles but not handwriting yet (you type written answers from
pictures Tsek cuts out), and saves only in your browser. Inside a Claude artifact,
Claude also reads handwriting (see below).

## Features

- **Answer keys:** multiple choice, true/false, identification (alternate
  answers with `|`), enumeration ("give any 3 of these"), and essays with a
  rubric. Paste a whole key at once, like `BCADB ACDBA`.
- **Printable answer sheet:** fits A4 and short bond, with bubbles, lines, essay
  boxes, four black corner squares, and a code strip that says which exam, key
  and page it is. Long exams run to up to 4 pages.
- **Photo checking on the device:** Tsek finds the corner squares, straightens
  the photo and measures every bubble, with no internet
  ([`core/omr.ts`](frontend/src/core/omr.ts)). Double marks, light marks and poor
  erasures are flagged. Written answers show as straightened pictures to type
  from. Inside a Claude artifact, other paper and handwriting go to Claude.
  Unclear answers, near-miss spellings and AI-suggested essay scores are
  highlighted for review, and any mark can be flipped by hand.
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

Bubble reading runs in the browser. It uses the Rust checking core in
[`core/`](core/), compiled to WebAssembly and run in a background worker, and
falls back to the TypeScript reader in `frontend/src/core/` when the browser
can't run it. The two give the same answers; a test compares them. Reading handwriting needs the backend, which
arrives in Phase 3; until then, teachers type written answers. Without Supabase keys (as on the GitHub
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

Tsek uses **Tinta**, a design language taken from a checked paper:

- **Colours:** bond paper `#F6F5F0`, ink `#12142B`, highlighter `#E4FF3C`
  (only as a fill, with ink on top), red pen `#E0301E` (only for marks),
  and the blue rule `#DCE4F3`. Dark mode is **Pisara**, chalk on a green
  board (`#14231C`, `#EDEFE6`).
- **Type:** Bricolage Grotesque for headlines and numbers, Inter Tight for
  the interface, JetBrains Mono for keys and small labels, and Caveat for
  red-pen marks.
- **Motifs:** the ✓ in the wordmark, answer bubbles on the tabs, a
  red-pen circle around scores, a highlighter sweep behind one word of a
  headline, the edge of a paper stack on cards, and ruled paper behind the
  app.

The tokens live in [`frontend/src/styles/tokens.css`](frontend/src/styles/tokens.css).
Every animation stops when the phone asks for reduced motion.

## Project layout

| Folder | What's in it |
|---|---|
| [`frontend/`](frontend/) | The web app the teacher uses |
| [`core/`](core/) | The checking core in Rust: sheet layout, bubble reading, scoring, item analysis |
| [`backend/`](backend/) | API server and database (planned) |
| [`agents/`](agents/) | The prompts Tsek sends to Claude |
| [`documents/`](documents/) | Plans and design notes. Start with [`PLAN.md`](documents/PLAN.md) |

## Develop

From the repository root:

```sh
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit, flow, and SSR hydration tests
npm run build    # Build the Rust core, typecheck, build client + SSR bundles, prerender
```

The Rust core needs [Rust](https://rustup.rs) and its WebAssembly target:

```sh
rustup target add wasm32-unknown-unknown
npm --prefix frontend run build:wasm   # core/ → frontend/src/wasm/*.wasm
cargo test --manifest-path core/Cargo.toml --all-features
```

Without it, `npm run dev` and `npm test` still work: the app uses the
TypeScript reader, and the tests that compare the two cores are skipped
(in CI they must run). To try a reader on a phone, open the app once with
`?engine=ts`, `?engine=rust` or `?engine=compare`; compare reads each photo
with both and logs the timings and any difference to the console.

See [`documents/PLAN.md`](documents/PLAN.md) for the roadmap.
