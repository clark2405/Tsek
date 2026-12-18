/** The API's use of Supabase, with the service role key (server only). */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Deps } from './app.ts';

/** The first day of this month in Manila, as the database counts it. */
export function manilaMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')!.value;
  const m = parts.find((p) => p.type === 'month')!.value;
  return `${y}-${m}-01`;
}

export function serviceClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function supabaseDeps(db: SupabaseClient): Pick<Deps, 'verify' | 'claim' | 'refund' | 'used'> {
  return {
    async verify(token) {
      const { data, error } = await db.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    async claim(teacherId, cap, n) {
      const { data, error } = await db.rpc('tsek_claim_photos', { p_teacher: teacherId, p_cap: cap, p_n: n });
      if (error) throw new Error(`claim: ${error.message}`);
      return Number(data);
    },
    async refund(teacherId, n) {
      const { error } = await db.rpc('tsek_refund_photos', { p_teacher: teacherId, p_n: n });
      if (error) throw new Error(`refund: ${error.message}`);
    },
    async used(teacherId) {
      const { data, error } = await db
        .from('usage')
        .select('photos_read')
        .eq('teacher_id', teacherId)
        .eq('month', manilaMonth())
        .maybeSingle();
      if (error) throw new Error(`usage: ${error.message}`);
      return data?.photos_read ?? 0;
    },
  };
}
