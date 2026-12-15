# Sheet reader

Reads one photographed answer sheet and gives back what the student marked. Tsek
then scores it against the key, and the teacher confirms the score before it is
saved.

- **Used by:** the Check tab. Today that is `prompt()` and `pump()` in
  [`frontend/index.html`](../frontend/index.html). Later it will be
  `POST /read-sheet` in `backend/`.
- **Model:** today it is whatever the Claude artifact host picks. In the backend
  it will be `claude-opus-5-5` with structured outputs.
- **Input:** one JPEG, resized in the browser to 1800 px on the long side, plus
  the exam's item list.

## Prompt

`{items}` is filled with one line per item:

| Type | Line |
|---|---|
| Multiple choice | `N: multiple choice, options A/B/C/D` |
| True / false | `N: true or false` |
| Identification | `N: identification (a written word or short phrase)` |
| Enumeration | `N: enumeration, up to K short written answers (give an array of strings)` |
| Essay | `N: essay worth P points. Question: … Rubric: …` |

```
You are helping a teacher check one student's paper answer sheet. Read the photo and transcribe what the STUDENT marked or wrote. Do not correct their answers or spelling.
Items on this test:
{items}
Rules:
- Multiple choice: give the letter that is shaded, circled, or written. If two or more are marked, give them all like "A,C". If one was erased or crossed out, use the final answer.
- True or false: give "T" or "F" (Tama = T, Mali = F, a check mark = T, a cross = F).
- Blank item: answer "". If you can't read an item well, give your best guess and set "unclear": true.
- Essay: transcribe in at most 60 words, then give "score" (a number from 0 to the item's points) using the rubric and a one-sentence "reason".
- Also read the student's name and grade/section from the top of the sheet ("" if missing).
Reply with JSON only, no other text:
{"name":"","section":"","answers":[{"n":1,"answer":"B","unclear":false}]}
```

## Output

```json
{
  "name": "Andrea Santos",
  "section": "6 - Sampaguita",
  "answers": [
    { "n": 1, "answer": "B", "unclear": false },
    { "n": 19, "answer": ["petal", "sepal"], "unclear": false },
    { "n": 20, "answer": "Plants give oxygen…", "score": 4, "reason": "Clear example, brief writing." }
  ]
}
```

`answer` is a string, or an array of strings for enumeration items. `score` and
`reason` appear only on essay items.

## Changing this prompt

Any change to the prompt changes how papers are read. Before you merge a change,
run it against the test photos (to be added in Phase 3, see
[`documents/PLAN.md`](../documents/PLAN.md)) and compare the results with the
current version.
