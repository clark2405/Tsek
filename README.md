# Tsek ✓

A free exam checker for teachers, inspired by [GradeChum](https://chum-app.pages.dev/).

Make an answer key, print the answer sheet Tsek generates, then photograph each
student's paper. Claude reads the answers, Tsek marks them against the key, and
the teacher confirms every score before it is saved.

**Try it:** [clark2405.github.io/tsek](https://clark2405.github.io/tsek). The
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

Tsek is a single self-contained `index.html`, built to run as a
[Claude artifact](https://claude.ai). Inside Claude it uses:

| Capability  | Used for                                                  |
|-------------|-----------------------------------------------------------|
| `db` + `user` | Exams and results, stored privately per teacher         |
| `sample`    | Reading answer-sheet photos (and suggesting essay scores) |
| `downloads` | Answer sheets and CSV exports                             |

Opened on its own in a browser, it still works for typing answers in, results,
and item analysis, and saves to that browser's `localStorage`. Photo reading
needs Claude.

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

## Develop

No build step. Edit `index.html` and open it in a browser.
