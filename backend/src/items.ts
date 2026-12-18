import { z } from 'zod';

/** One item of the exam, as the app sends it. Only what reading needs. */
export const Item = z.object({
  type: z.enum(['mc', 'tf', 'id', 'enum', 'essay']),
  opts: z.coerce.number().int().min(2).max(8).catch(4),
  need: z.coerce.number().int().min(1).max(20).catch(1),
  pts: z.coerce.number().min(0).max(100).catch(1),
  q: z.string().max(2000).catch(''),
  rubric: z.string().max(2000).catch(''),
});
export type Item = z.infer<typeof Item>;

const LETTERS = 'ABCDEFGH';

/** The line for item `n` in the prompt; the same wording as agents/sheet-reader.md. */
export function itemLine(it: Item, n: number): string {
  if (it.type === 'mc') return `${n}: multiple choice, options ${LETTERS.slice(0, it.opts).split('').join('/')}`;
  if (it.type === 'tf') return `${n}: true or false`;
  if (it.type === 'id') return `${n}: identification (a written word or short phrase)`;
  if (it.type === 'enum') return `${n}: enumeration, up to ${it.need} short written answers (give them in "parts")`;
  return `${n}: essay worth ${it.pts} points. Question: ${it.q || '(not given)'}. Rubric: ${it.rubric || '(none; judge completeness and correctness)'}`;
}
