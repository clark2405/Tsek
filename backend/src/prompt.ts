/**
 * What Claude is told. The rules are the same for every paper, so they sit in
 * the system prompt; the exam's items and the pictures go in the message.
 * Keep this in step with agents/sheet-reader.md.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { itemLine, type Item } from './items.ts';

export const SYSTEM_PROMPT = `You are helping a teacher in the Philippines check students' paper answer sheets. Read the pictures and transcribe what the STUDENT marked or wrote. Do not correct their answers or spelling.
Rules:
- Multiple choice: give the letter that is shaded, circled, or written. If two or more are marked, give them all like "A,C". If one was erased or crossed out, use the final answer.
- True or false: give "T" or "F" (Tama = T, Mali = F, a check mark = T, a cross = F).
- Identification: the word or phrase as written, in English or Filipino.
- Enumeration: each separate answer as one entry in "parts", in the order written; leave "answer" as "".
- Essay: transcribe in at most 60 words, then give "score" (a number from 0 to the item's points) using the rubric and a one-sentence "reason".
- For items that are not essays, give "score": 0 and "reason": "".
- Blank item: answer "" (and "parts": []).
- "confidence" is how sure you are of the reading: "high", "medium" or "low". If you can't read an item well, give your best guess with "low".
- Give exactly one answer for each item number you are asked about, and no others.
- Also read the student's name and grade/section ("" if missing).`;

export type Image = { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };

function image(img: Image): Anthropic.Beta.BetaImageBlockParam {
  return { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } };
}

/** A whole page (or pages) of any paper, not only a Tsek sheet. */
export function photoMessage(items: Item[], pages: Image[]): Anthropic.Beta.BetaContentBlockParam[] {
  const lines = items.map((it, i) => itemLine(it, i + 1)).join('\n');
  return [
    ...pages.flatMap((p, i) => [
      { type: 'text' as const, text: pages.length > 1 ? `Page ${i + 1} of ${pages.length}:` : 'The paper:' },
      image(p),
    ]),
    {
      type: 'text',
      text: `Items on this test (numbered 1 to ${items.length}):\n${lines}\nThe paper may not be a Tsek sheet: find each item by its number. Read the name and section from the top of the first page.`,
    },
  ];
}

/** The written boxes cut from a Tsek sheet: one picture per item, and maybe the name box. */
export function boxesMessage(
  items: Item[],
  boxes: { n: number; image: Image }[],
  name?: Image
): Anthropic.Beta.BetaContentBlockParam[] {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (name) content.push({ type: 'text', text: 'Name and section box:' }, image(name));
  for (const b of boxes) {
    content.push({ type: 'text', text: `Box for ${itemLine(items[b.n - 1]!, b.n)}` }, image(b.image));
  }
  content.push({
    type: 'text',
    text: `Each picture is the answer box for the item named just before it, cut from the sheet. Read only items ${boxes
      .map((b) => b.n)
      .join(', ')}.${name ? '' : ' There is no name box: give name and section as "".'}`,
  });
  return content;
}
