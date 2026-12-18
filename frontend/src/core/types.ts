export type ItemType = 'mc' | 'tf' | 'id' | 'enum' | 'essay';

export type FlagType = '' | 'unclear' | 'near' | 'multi' | 'ai';

export interface ExamItem {
  type: ItemType;
  key: string;
  pts: number | string;
  opts: number;
  need: number | string;
  q: string;
  rubric: string;
  choices?: string[];
}

export interface Exam {
  id: string;
  title: string;
  subject: string;
  section: string;
  lenient: boolean;
  hasQuestions?: boolean;
  at: number;
  items: ExamItem[];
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
