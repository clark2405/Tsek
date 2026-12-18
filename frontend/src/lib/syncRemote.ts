import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassListRecord, ExamRecord, PullPage, ResultRecord, SyncRemote } from './sync';
import type { TeacherProfile } from '../core/types';

const PAGE = 500;

/** The sync engine's server: Supabase tables, behind row-level security. */
export function supabaseRemote(client: SupabaseClient, teacherId: string): SyncRemote {
  type Table = 'exams' | 'results' | 'class_lists';
  async function pushRows(table: Table, rows: (ExamRecord | ResultRecord | ClassListRecord)[]) {
    for (let i = 0; i < rows.length; i += PAGE) {
      const batch = rows.slice(i, i + PAGE).map((r) => ({ ...r, teacher_id: teacherId }));
      const { error } = await client.from(table).upsert(batch, { onConflict: 'teacher_id,id' });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
  }

  async function pullTable<T>(table: Table, since: string | null): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = client.from(table).select('*').order('updated_at', { ascending: true }).order('id');
      if (since) q = q.gte('updated_at', since);
      const { data, error } = await q.range(from, from + PAGE - 1);
      if (error) throw new Error(`${table}: ${error.message}`);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < PAGE) return out;
    }
  }

  return {
    pushExams: (rows) => pushRows('exams', rows),
    pushResults: (rows) => pushRows('results', rows),
    pushClassLists: (rows) => pushRows('class_lists', rows),
    async pull(since): Promise<PullPage> {
      const exams = await pullTable<ExamRecord>('exams', since);
      const results = await pullTable<ResultRecord>('results', since);
      const classLists = await pullTable<ClassListRecord>('class_lists', since);
      return { exams, results, classLists };
    },
  };
}

/** Keeps the teachers row in step with the profile; the account's own metadata stays the main copy. */
export async function saveTeacherRow(client: SupabaseClient, teacherId: string, p: TeacherProfile) {
  const { error } = await client.from('teachers').upsert(
    {
      id: teacherId,
      name: (p.name || '').slice(0, 200),
      display_name: (p.displayName || '').slice(0, 200),
      school: (p.school || '').slice(0, 300),
      grade_levels: (p.gradeLevels || []).slice(0, 20),
      sections: (p.sections || []).slice(0, 100),
      theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system',
      onboarding_completed: !!p.onboardingCompleted,
    },
    { onConflict: 'id' }
  );
  if (error) throw new Error(`teachers: ${error.message}`);
}
