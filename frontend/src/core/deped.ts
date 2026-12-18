/**
 * The quarterly reports public school teachers file, filled in from checked exams.
 *
 * - MPS report: Mean Percentage Score for each section, with the mastery level.
 * - Item analysis: how many got each item right, and the least-mastered
 *   competencies.
 * - Class record: Written Work, Performance Tasks and Quarterly Assessment,
 *   weighted and transmuted as DepEd Order No. 8, s. 2015 sets out.
 * - Table of specifications: items per competency and cognitive level.
 *
 * Divisions use different templates; these follow the common layout and give
 * plain tables that paste into any of them.
 */
import { examMax, itemMax } from './scoring';
import { MASTERY } from './stats';
import type { CognitiveLevel, Exam, ExamResult, GradeComponent } from './types';

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

export function masteryLevel(mps: number): string {
  return (MASTERY.find(([t]) => mps >= t) ?? MASTERY[MASTERY.length - 1]!)[1];
}

// ---------------------------------------------------------------------------
// MPS
// ---------------------------------------------------------------------------

export interface MpsRow {
  section: string;
  /** Papers checked. */
  n: number;
  /** Highest possible score of the test. */
  hps: number;
  totalScore: number;
  mean: number;
  /** Mean Percentage Score: the mean as a percent of the highest possible score. */
  mps: number;
  level: string;
  highest: number;
  lowest: number;
  /** Papers at 75% or more. */
  passed: number;
}

function mpsOf(section: string, hps: number, rs: ExamResult[]): MpsRow {
  const scores = rs.map((r) => Number(r.total) || 0);
  const totalScore = scores.reduce((a, b) => a + b, 0);
  const mean = scores.length ? totalScore / scores.length : 0;
  const mps = hps ? round2((mean / hps) * 100) : 0;
  return {
    section,
    n: scores.length,
    hps,
    totalScore,
    mean: round2(mean),
    mps,
    level: masteryLevel(mps),
    highest: scores.length ? Math.max(...scores) : 0,
    lowest: scores.length ? Math.min(...scores) : 0,
    passed: hps ? scores.filter((v) => v / hps >= 0.75).length : 0,
  };
}

/** One row per section (by the section written on each paper), then all sections together. */
export function mpsReport(exam: Exam, results: ExamResult[]): { rows: MpsRow[]; all: MpsRow | null } {
  const rs = results.filter((r) => r.examId === exam.id);
  const hps = examMax(exam);
  const bySection = new Map<string, ExamResult[]>();
  for (const r of rs) {
    const s = (r.section || exam.section || '').trim() || 'No section';
    bySection.set(s, [...(bySection.get(s) ?? []), r]);
  }
  const rows = [...bySection.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([s, list]) => mpsOf(s, hps, list));
  return { rows, all: rs.length ? mpsOf('All sections', hps, rs) : null };
}

// ---------------------------------------------------------------------------
// Item analysis and competencies
// ---------------------------------------------------------------------------

/** Below this share of the class getting it right, a competency is least mastered. */
export const LEAST_MASTERED_BELOW = 75;

export interface ItemRow {
  n: number;
  competency: string;
  /** Papers that got the item fully right. */
  correct: number;
  /** Share of the item's points earned across the class, in percent. */
  percent: number;
  level: string;
}

export interface CompetencyRow {
  competency: string;
  items: number[];
  percent: number;
  level: string;
  leastMastered: boolean;
}

export function itemAnalysis(exam: Exam, results: ExamResult[]): { items: ItemRow[]; competencies: CompetencyRow[] } {
  const rs = results.filter((r) => r.examId === exam.id);
  const items: ItemRow[] = exam.items.map((it, i) => {
    const m = itemMax(it);
    const earned = rs.map((r) => Math.min(m, Number(r.rows[i]?.earned) || 0));
    const percent = rs.length && m ? round2((earned.reduce((a, b) => a + b, 0) / (rs.length * m)) * 100) : 0;
    return {
      n: i + 1,
      competency: (it.competency || '').trim(),
      correct: earned.filter((e) => m > 0 && e >= m).length,
      percent,
      level: masteryLevel(percent),
    };
  });

  const byComp = new Map<string, number[]>();
  for (const row of items) {
    const c = row.competency || 'Not tagged';
    byComp.set(c, [...(byComp.get(c) ?? []), row.n]);
  }
  const competencies = [...byComp.entries()].map(([competency, nums]) => {
    // Weighted by points, so a 5-point essay counts more than a 1-point item.
    let got = 0;
    let max = 0;
    for (const n of nums) {
      const it = exam.items[n - 1]!;
      const m = itemMax(it);
      max += m * rs.length;
      got += rs.reduce((s, r) => s + Math.min(m, Number(r.rows[n - 1]?.earned) || 0), 0);
    }
    const percent = max ? round2((got / max) * 100) : 0;
    return { competency, items: nums, percent, level: masteryLevel(percent), leastMastered: percent < LEAST_MASTERED_BELOW };
  });
  competencies.sort((a, b) => a.percent - b.percent || a.items[0]! - b.items[0]!);
  return { items, competencies };
}

// ---------------------------------------------------------------------------
// Class record
// ---------------------------------------------------------------------------

export type Weights = Record<GradeComponent, number>;

/** Component weights in percent, from DepEd Order No. 8, s. 2015. */
export const WEIGHT_PRESETS: ReadonlyArray<{ id: string; label: string; weights: Weights }> = [
  { id: 'lang', label: 'Languages, AP, EsP (Grades 1–10)', weights: { ww: 30, pt: 50, qa: 20 } },
  { id: 'scimath', label: 'Science, Math (Grades 1–10)', weights: { ww: 40, pt: 40, qa: 20 } },
  { id: 'mapeh', label: 'MAPEH, EPP/TLE (Grades 1–10)', weights: { ww: 20, pt: 60, qa: 20 } },
  { id: 'shs-core', label: 'Senior High: core subjects', weights: { ww: 25, pt: 50, qa: 25 } },
  { id: 'shs-academic', label: 'Senior High: academic track, other subjects', weights: { ww: 25, pt: 45, qa: 30 } },
  { id: 'shs-immersion', label: 'Senior High: work immersion, research, exhibit', weights: { ww: 35, pt: 40, qa: 25 } },
  { id: 'shs-tvl', label: 'Senior High: TVL, sports, arts and design', weights: { ww: 20, pt: 60, qa: 20 } },
];

export const COMPONENT_LABEL: Record<GradeComponent, string> = {
  ww: 'Written Work',
  pt: 'Performance Tasks',
  qa: 'Quarterly Assessment',
};

/**
 * The DepEd transmutation table: 60 and above maps to 75–100 in steps of 1.60;
 * below 60 maps to 60–74 in steps of 4. Worked in hundredths so 61.60 is 76
 * and 61.59 is 75, exactly as the printed table reads.
 */
export function transmute(initialGrade: number): number {
  const h = Math.floor(Math.max(0, Math.min(100, initialGrade)) * 100 + 1e-6);
  return h >= 6000 ? 75 + Math.floor((h - 6000) / 160) : 60 + Math.floor(h / 400);
}

/** The same person whatever the order, case, accents or commas: "Dela Cruz, Juan" = "juan dela cruz". */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

export interface RecordColumn {
  examId: string;
  title: string;
  hps: number;
}

export interface RecordComponent {
  component: GradeComponent;
  weight: number;
  columns: RecordColumn[];
  hps: number;
}

export interface RecordStudent {
  name: string;
  /** Per component: a score per column (null where there is no paper), the total, PS and WS. */
  parts: Record<GradeComponent, { scores: (number | null)[]; total: number; ps: number | null; ws: number | null }>;
  /** Null until every weighted component has at least one exam. */
  initialGrade: number | null;
  quarterlyGrade: number | null;
  missing: number;
}

export interface ClassRecord {
  components: RecordComponent[];
  students: RecordStudent[];
  /** Weighted components with no exam yet. */
  missingComponents: GradeComponent[];
}

/**
 * The class record for one quarter: each exam counts in its component; each
 * component's Percentage Score is its total over the highest possible score,
 * times 100; the Weighted Score is that times the weight; their sum is the
 * Initial Grade, transmuted to the Quarterly Grade. An exam with no
 * component is left out. PS and WS are rounded to
 * two decimals, as the class record template shows them. A missing paper
 * counts as zero and is counted in `missing`.
 */
export function classRecord(
  exams: Exam[],
  results: ExamResult[],
  weights: Weights,
  /** Learners to list even with no paper yet, e.g. from the class list. */
  everyone: string[] = []
): ClassRecord {
  const order: GradeComponent[] = ['ww', 'pt', 'qa'];
  const components: RecordComponent[] = order.map((component) => {
    const columns = exams
      .filter((e) => e.component === component)
      .sort((a, b) => a.at - b.at)
      .map((e) => ({ examId: e.id, title: e.title || 'Untitled exam', hps: examMax(e) }));
    return { component, weight: weights[component], columns, hps: columns.reduce((s, c) => s + c.hps, 0) };
  });

  const examIds = new Set(exams.map((e) => e.id));
  const people = new Map<string, { name: string; scores: Map<string, number> }>();
  for (const r of results) {
    if (!examIds.has(r.examId)) continue;
    const key = nameKey(r.name);
    if (!key) continue;
    const p = people.get(key) ?? { name: r.name.trim(), scores: new Map<string, number>() };
    // Two papers for one student on one exam: keep the later one.
    p.scores.set(r.examId, Number(r.total) || 0);
    people.set(key, p);
  }

  for (const name of everyone) {
    const key = nameKey(name);
    if (key && !people.has(key)) people.set(key, { name: name.trim(), scores: new Map<string, number>() });
  }

  const missingComponents = components.filter((c) => c.weight > 0 && c.columns.length === 0).map((c) => c.component);

  const students: RecordStudent[] = [...people.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => {
      let missing = 0;
      let ig = 0;
      const parts = {} as RecordStudent['parts'];
      for (const c of components) {
        const scores = c.columns.map((col) => {
          const v = p.scores.get(col.examId);
          if (v == null) missing++;
          return v ?? null;
        });
        const total = scores.reduce<number>((s, v) => s + (v ?? 0), 0);
        const ps = c.hps ? round2((total / c.hps) * 100) : null;
        const ws = ps == null ? null : round2((ps * c.weight) / 100);
        ig += ws ?? 0;
        parts[c.component] = { scores, total, ps, ws };
      }
      const initialGrade = missingComponents.length ? null : round2(ig);
      return {
        name: p.name,
        parts,
        initialGrade,
        quarterlyGrade: initialGrade == null ? null : transmute(initialGrade),
        missing,
      };
    });

  return { components, students, missingComponents };
}

// ---------------------------------------------------------------------------
// Table of specifications
// ---------------------------------------------------------------------------

export const LEVELS: ReadonlyArray<{ id: CognitiveLevel; label: string }> = [
  { id: 'remember', label: 'Remembering' },
  { id: 'understand', label: 'Understanding' },
  { id: 'apply', label: 'Applying' },
  { id: 'analyze', label: 'Analyzing' },
  { id: 'evaluate', label: 'Evaluating' },
  { id: 'create', label: 'Creating' },
];

export interface TosRow {
  competency: string;
  items: number[];
  count: number;
  /** Share of the test's items, in percent. */
  percent: number;
  points: number;
  byLevel: Record<CognitiveLevel | 'none', number[]>;
}

export function tableOfSpecs(exam: Exam): { rows: TosRow[]; total: TosRow } {
  const blankLevels = (): TosRow['byLevel'] => ({
    remember: [], understand: [], apply: [], analyze: [], evaluate: [], create: [], none: [],
  });
  const rows = new Map<string, TosRow>();
  const total: TosRow = { competency: 'Total', items: [], count: 0, percent: 100, points: 0, byLevel: blankLevels() };
  exam.items.forEach((it, i) => {
    const c = (it.competency || '').trim() || 'Not tagged';
    const row = rows.get(c) ?? { competency: c, items: [], count: 0, percent: 0, points: 0, byLevel: blankLevels() };
    for (const r of [row, total]) {
      r.items.push(i + 1);
      r.count++;
      r.points += itemMax(it);
      r.byLevel[it.level ?? 'none'].push(i + 1);
    }
    rows.set(c, row);
  });
  const n = exam.items.length || 1;
  const list = [...rows.values()].map((r) => ({ ...r, percent: round2((r.count / n) * 100) }));
  if (!exam.items.length) total.percent = 0;
  return { rows: list, total };
}

/** Item numbers as a teacher writes them: 1–5, 8, 10–12. */
export function itemRanges(nums: number[]): string {
  const s = [...nums].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j]! + 1) j++;
    out.push(j > i ? `${s[i]}–${s[j]}` : `${s[i]}`);
    i = j + 1;
  }
  return out.join(', ');
}

/** Tab-separated, for pasting into Excel or Google Sheets. */
export function toTSV(rows: (string | number | null)[][]): string {
  return rows.map((r) => r.map((c) => (c == null ? '' : String(c).replace(/[\t\n\r]+/g, ' '))).join('\t')).join('\n');
}
