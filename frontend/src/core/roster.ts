/**
 * Class lists: reading a pasted list, and matching the name on a paper to
 * the right learner. Names are compared without case, accents, commas or
 * word order, so "DELA CRUZ, Juan M." on the list is "Juan Dela Cruz" on a
 * paper.
 */
import { nameKey } from './deped';
import { lev } from './scoring';
import type { ClassList } from './types';

const HEADER = /^(no\.?|#|lrn|names?|learners?(['’]s)? names?|full names?|boys|girls|male|female|total.*|sex)$/i;

/**
 * One learner per line, as pasted from a spreadsheet or a typed list. Takes
 * the name cell from rows with an LRN or a sex column, drops numbering and
 * headings, and keeps the first of any repeated name.
 */
export function parseClassList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const cells = raw
      .split(/\t|\s{3,}/)
      .map((c) => c.trim())
      .filter(Boolean);
    // The name is the cell with the most letters.
    let best = '';
    for (const c of cells) {
      const letters = c.replace(/[^\p{L}]/gu, '').length;
      if (letters > best.replace(/[^\p{L}]/gu, '').length) best = c;
    }
    const name = best
      .replace(/^\d+\s*[.)-]?\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name || HEADER.test(name) || name.replace(/[^\p{L}]/gu, '').length < 2) continue;
    const key = nameKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function tokens(name: string): string[] {
  return nameKey(name).split(' ').filter(Boolean);
}

/** The letters of a name in its own order, for "delacruz" against "Dela Cruz". */
function flat(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/** How well a paper's name fits a listed name: 0 (not at all) to 1. */
function fit(paper: string[], listed: string[], joined: string): number {
  if (!paper.length) return 0;
  let got = 0;
  const used = new Set<number>();
  for (const t of paper) {
    let best = 0;
    let at = -1;
    listed.forEach((l, i) => {
      if (used.has(i)) return;
      let v = 0;
      if (l === t) v = 1;
      else if (t.length === 1 && l.startsWith(t)) v = 0.7;
      else if (t.length >= 4 && l.length >= 4 && lev(t, l) <= 1) v = 0.85;
      if (v > best) {
        best = v;
        at = i;
      }
    });
    // "delacruz" for "dela cruz".
    if (best < 1 && t.length >= 6 && joined.includes(t)) best = 0.9;
    if (at >= 0 && best > 0) used.add(at);
    got += best;
  }
  return got / paper.length;
}

export interface NameMatch {
  /** The name as it is on the class list. */
  name: string;
  exact: boolean;
}

/**
 * The learner on the list this paper's name belongs to, or null when no
 * name fits well or two fit equally well.
 */
export function matchName(name: string, list: string[]): NameMatch | null {
  const key = nameKey(name);
  if (!key) return null;
  const exact = list.find((n) => nameKey(n) === key);
  if (exact) return { name: exact, exact: true };
  const paper = tokens(name);
  let best: string | null = null;
  let bestFit = 0;
  let tie = false;
  for (const n of list) {
    const f = fit(paper, tokens(n), flat(n));
    if (f > bestFit + 1e-9) {
      best = n;
      bestFit = f;
      tie = false;
    } else if (Math.abs(f - bestFit) < 1e-9 && f > 0) {
      tie = true;
    }
  }
  // One word must match exactly ("Juan" alone fits every Juan), so two or more
  // words, or one long, unique word.
  const enough = paper.length >= 2 ? bestFit >= 0.8 : bestFit === 1 && paper[0]!.length >= 4;
  return best && enough && !tie ? { name: best, exact: false } : null;
}

/** The class list for a section, matched without case or extra spaces. */
export function listFor(lists: ClassList[], section: string): ClassList | undefined {
  const key = section.trim().toLowerCase();
  return key ? lists.find((c) => c.section.trim().toLowerCase() === key) : undefined;
}

/** Learners on the list with no paper among these names. */
export function noPaperYet(list: string[], paperNames: string[]): string[] {
  const have = new Set<string>();
  for (const p of paperNames) {
    const m = matchName(p, list);
    if (m) have.add(m.name);
  }
  return list.filter((n) => !have.has(n));
}
