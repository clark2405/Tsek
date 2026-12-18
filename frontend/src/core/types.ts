export type ItemType = 'mc' | 'tf' | 'id' | 'enum' | 'essay';

export type FlagType = '' | 'unclear' | 'near' | 'multi' | 'ai';

/** Revised Bloom's levels, as DepEd tables of specifications use them. */
export type CognitiveLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';

/** Where an exam counts in the class record (DepEd Order No. 8, s. 2015). */
export type GradeComponent = 'ww' | 'pt' | 'qa';

export interface ExamItem {
  type: ItemType;
  key: string;
  pts: number | string;
  opts: number;
  need: number | string;
  q: string;
  rubric: string;
  choices?: string[];
  /** The learning competency (MELC) this item checks, e.g. "S6MT-Ia-c-1 Describe…". */
  competency?: string;
  level?: CognitiveLevel;
}

export interface Exam {
  id: string;
  title: string;
  subject: string;
  section: string;
  lenient: boolean;
  hasQuestions?: boolean;
  /** 1 to 4. */
  quarter?: number;
  component?: GradeComponent;
  at: number;
  items: ExamItem[];
}

/** The learners in one section, as the teacher pasted them. */
export interface ClassList {
  id: string;
  section: string;
  names: string[];
  at: number;
}

export interface ResultRow {
  ans: string;
  earned: number;
  over?: boolean;
  flag?: FlagType;
  ai?: number | null;
  reason?: string;
}

export interface ExamResult {
  id: string;
  examId: string;
  name: string;
  section: string;
  at: number;
  rows: ResultRow[];
  total: number;
  max: number;
}

/** Straightened images of the written boxes, cut from a sheet photo. Never saved. */
export interface ReviewCrops {
  name?: string;
  items: Record<number, string>;
}

export interface ReviewDraft {
  qid?: string;
  rid?: string;
  at?: number;
  examId: string;
  name: string;
  section: string;
  url: string;
  rows: ResultRow[];
  /** The id the paper will be saved under; written answers being read wait on it. */
  resultId?: string;
  /** 'sheet' when read on the device from a Tsek sheet. */
  source?: 'sheet' | 'claude' | 'typed';
  pages?: number[];
  pageCount?: number;
  crops?: ReviewCrops;
}

export interface SheetReadAnswer {
  n: number | string;
  answer?: string | string[];
  unclear?: boolean;
  score?: number | string | null;
  reason?: string;
}

export interface SheetReadOutput {
  name?: string;
  section?: string;
  answers?: SheetReadAnswer[];
}

export interface TeacherProfile {
  name: string;
  displayName: string;
  school: string;
  gradeLevels: string[];
  sections: string[];
  theme: 'light' | 'dark' | 'system';
  onboardingCompleted: boolean;
}

export interface ExamSummary {
  n: number;
  mean: number;
  sd: number;
  mps: number;
  hi: number;
  lo: number;
  mx: number;
  lvl: string;
  pass: number;
}

export interface ItemStat {
  i: number;
  it: ExamItem;
  p: number;
  D: number;
  opts: Record<string, number> | null;
}

export type Tone = '' | 'mint' | 'warn' | 'grave';
