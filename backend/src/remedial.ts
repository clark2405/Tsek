/**
 * Drafts a short remedial quiz from the items a class found hardest. Claude
 * writes new items on the same competencies (not copies), with their answer
 * keys, for the teacher to edit before printing.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { MODEL, ReadError, toReadError } from './claude.ts';

/** One item the class missed, as the app sends it. */
export const MissedItem = z.object({
  type: z.enum(['mc', 'tf', 'id', 'enum', 'essay']),
  q: z.string().max(2000).catch(''),
  key: z.string().max(500).catch(''),
  choices: z.array(z.string().max(500)).max(8).catch([]),
  competency: z.string().max(500).catch(''),
  /** Share of the class that got it right, 0 to 100. */
  percent: z.coerce.number().min(0).max(100).catch(0),
});
export type MissedItem = z.infer<typeof MissedItem>;

export const RemedialBody = z.object({
  subject: z.string().max(200).catch(''),
  title: z.string().max(300).catch(''),
  items: z.array(MissedItem).min(1).max(20),
  count: z.coerce.number().int().min(3).max(20).catch(10),
});
export type RemedialRequest = z.infer<typeof RemedialBody>;

/** The shape Claude must reply in. */
export const Draft = z.object({
  items: z.array(
    z.object({
      type: z.enum(['mc', 'tf', 'id']),
      competency: z.string(),
      q: z.string(),
      choices: z.array(z.string()).describe('Four choices for multiple choice; empty otherwise'),
      key: z.string().describe('Multiple choice: the letter A to D. True or false: T or F. Identification: the answer'),
    })
  ),
});
export type Draft = z.infer<typeof Draft>;

/** One drafted item, in the app's item shape (frontend/src/core/types.ts ExamItem). */
export interface DraftItem {
  type: 'mc' | 'tf' | 'id';
  q: string;
  key: string;
  choices: string[];
  opts: number;
  pts: number;
  need: number;
  rubric: string;
  competency: string;
}

export const REMEDIAL_PROMPT = `You write short remedial quizzes for public school teachers in the Philippines.
You get the items a class found hardest on a test, with how many got each right. Write NEW items that check the same learning competencies, so students practise the idea again rather than memorising the old answer.
Rules:
- Never copy an old item, and never reuse an old item's exact answer as the only thing to remember.
- Give more items to the competencies the class did worst on.
- Use the language of the original items (English or Filipino). Keep the wording simple and suited to the grade.
- Mostly multiple choice with exactly four choices, plus some true or false and identification.
- Multiple choice: "key" is the letter of the right choice (A to D); put the right answer in a different position across items. True or false: "key" is "T" or "F", and "choices" is []. Identification: "key" is the short answer, and "choices" is [].
- Each item checks one thing, has one clearly right answer, and needs no picture.
- "competency" is the competency of the old items it practises ("" if none was given).`;

function missedLine(it: MissedItem, i: number): string {
  const parts = [`${i + 1}. (${it.percent.toFixed(0)}% got it right)`];
  if (it.competency) parts.push(`Competency: ${it.competency}.`);
  parts.push(`Question: ${it.q || '(not given)'}`);
  if (it.type === 'mc' && it.choices.length) {
    parts.push(`Choices: ${it.choices.map((c, j) => `${'ABCDEFGH'[j]}. ${c || '(blank)'}`).join('; ')}.`);
  }
  if (it.key) parts.push(`Answer: ${it.key}.`);
  return parts.join(' ');
}

export function remedialMessage(req: RemedialRequest): string {
  return [
    req.subject || req.title ? `Test: ${[req.subject, req.title].filter(Boolean).join(', ')}.` : '',
    'The items the class found hardest:',
    ...req.items.map(missedLine),
    `Write ${req.count} new items.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Keeps only items the app can use, in its shape, and at most `count`. */
export function tidyDraft(draft: Draft, count: number): DraftItem[] {
  const out: DraftItem[] = [];
  for (const d of draft.items) {
    const q = d.q.trim();
    if (!q) continue;
    const base = { q, pts: 1, need: 1, rubric: '', competency: d.competency.trim() };
    if (d.type === 'mc') {
      const choices = d.choices.map((c) => c.trim()).filter(Boolean).slice(0, 4);
      if (choices.length < 2) continue;
      let key = d.key.trim().toUpperCase();
      if (!/^[A-D]$/.test(key)) {
        // A key written out as the answer: find its letter.
        const at = choices.findIndex((c) => c.toLowerCase() === d.key.trim().toLowerCase());
        key = at >= 0 ? 'ABCD'[at]! : '';
      }
      if (!key || 'ABCD'.indexOf(key) >= choices.length) continue;
      out.push({ ...base, type: 'mc', key, choices, opts: choices.length });
    } else if (d.type === 'tf') {
      const k = d.key.trim().toUpperCase();
      const key = k.startsWith('T') ? 'T' : k.startsWith('F') ? 'F' : '';
      if (!key) continue;
      out.push({ ...base, type: 'tf', key, choices: [], opts: 4 });
    } else {
      const key = d.key.trim();
      if (!key) continue;
      out.push({ ...base, type: 'id', key, choices: [], opts: 4 });
    }
    if (out.length >= count) break;
  }
  return out;
}

export async function draftRemedial(client: Anthropic, req: RemedialRequest): Promise<DraftItem[]> {
  let message;
  try {
    message = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(Draft) },
      system: REMEDIAL_PROMPT,
      messages: [{ role: 'user', content: remedialMessage(req) }],
    });
  } catch (err) {
    throw toReadError(err);
  }
  if (message.stop_reason === 'refusal') throw new ReadError('refused', 'Claude declined to write this quiz.');
  if (message.stop_reason === 'max_tokens') throw new ReadError('unreadable', 'The reply was cut off.');
  if (!message.parsed_output) throw new ReadError('unreadable', 'The reply could not be read.');
  const items = tidyDraft(message.parsed_output, req.count);
  if (!items.length) throw new ReadError('unreadable', 'No usable items came back.');
  return items;
}
