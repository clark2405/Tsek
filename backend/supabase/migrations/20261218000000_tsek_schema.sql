-- Tsek: teachers, exams, results, class lists and photo-reading usage.
--
-- Every row belongs to one teacher (auth.uid()). Row-level security lets a
-- teacher read and write only their own rows. The browser talks to these
-- tables directly with the anon key and the teacher's session; only the API
-- server (service role) may count photo reading.
--
-- Exams and results keep the JSON shapes the app already uses (items, rows),
-- so the scoring code carries over unchanged.
--
-- Sync: the app keeps a copy on the phone and pushes changes when it has
-- signal. `client_at` is the time of the change on the phone (ms); a write
-- that is older than the row already stored is ignored, so the newest edit
-- wins whichever phone sends it last. Deletes are kept as tombstones
-- (`deleted_at`) so other devices learn about them, then purged after 30 days.

-- ---------------------------------------------------------------------------
-- Teachers
-- ---------------------------------------------------------------------------

create table public.teachers (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 200),
  display_name text not null default '' check (char_length(display_name) <= 200),
  school text not null default '' check (char_length(school) <= 300),
  grade_levels text[] not null default '{}' check (cardinality(grade_levels) <= 20),
  sections text[] not null default '{}' check (cardinality(sections) <= 100),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.teachers is 'One row per teacher account: the profile set during onboarding.';

-- ---------------------------------------------------------------------------
-- Exams
-- ---------------------------------------------------------------------------

create table public.exams (
  teacher_id uuid not null default auth.uid() references public.teachers (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  title text not null default '' check (char_length(title) <= 300),
  subject text not null default '' check (char_length(subject) <= 200),
  section text not null default '' check (char_length(section) <= 200),
  lenient boolean not null default true,
  has_questions boolean not null default false,
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and pg_column_size(items) <= 1048576),
  -- Phase 4: where the exam sits in the class record.
  quarter smallint check (quarter between 1 and 4),
  component text check (component in ('ww', 'pt', 'qa')),
  -- The app's own time for the exam (last edited), kept as it sent it.
  at bigint not null default 0,
  client_at bigint not null check (client_at > 0),
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id)
);

create index exams_teacher_updated on public.exams (teacher_id, updated_at);

-- ---------------------------------------------------------------------------
-- Class lists (Phase 4): the learners in one section, for matching names
-- on papers and listing who has no paper yet.
-- ---------------------------------------------------------------------------

create table public.class_lists (
  teacher_id uuid not null default auth.uid() references public.teachers (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  section text not null default '' check (char_length(section) <= 200),
  names jsonb not null default '[]' check (jsonb_typeof(names) = 'array' and pg_column_size(names) <= 65536),
  at bigint not null default 0,
  client_at bigint not null check (client_at > 0),
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id)
);

create index class_lists_teacher_updated on public.class_lists (teacher_id, updated_at);

-- ---------------------------------------------------------------------------
-- Results (one checked paper)
-- ---------------------------------------------------------------------------

create table public.results (
  teacher_id uuid not null default auth.uid() references public.teachers (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  exam_id text not null,
  name text not null default '' check (char_length(name) <= 200),
  section text not null default '' check (char_length(section) <= 200),
  rows jsonb not null default '[]' check (jsonb_typeof(rows) = 'array' and pg_column_size(rows) <= 524288),
  total numeric not null default 0,
  max numeric not null default 0,
  -- The app's own time for the paper (when it was checked).
  at bigint not null default 0,
  client_at bigint not null check (client_at > 0),
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, exam_id) references public.exams (teacher_id, id) on delete cascade
);

create index results_teacher_updated on public.results (teacher_id, updated_at);
create index results_exam on public.results (teacher_id, exam_id);

-- ---------------------------------------------------------------------------
-- Photo-reading usage, counted by the API server
-- ---------------------------------------------------------------------------

create table public.usage (
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  photos_read integer not null default 0 check (photos_read >= 0),
  primary key (teacher_id, month)
);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Server time of every change, for "what changed since I last synced".
create function public.tsek_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- The newest edit wins: ignore a write older than the stored row. A row that
-- was deleted stays deleted unless the write is newer than the delete.
-- A phone whose clock runs far ahead could otherwise lock a row against
-- every later edit, so a time more than a day ahead is refused.
create function public.tsek_check_clock(p_client_at bigint) returns void
language plpgsql as $$
begin
  if p_client_at > (extract(epoch from now()) * 1000)::bigint + 86400000 then
    raise exception 'client_at is in the future' using errcode = '22023';
  end if;
end;
$$;

create function public.tsek_stamp() returns trigger
language plpgsql as $$
begin
  perform public.tsek_check_clock(new.client_at);
  new.updated_at := now();
  return new;
end;
$$;

create function public.tsek_newest_wins() returns trigger
language plpgsql as $$
begin
  perform public.tsek_check_clock(new.client_at);
  if new.client_at < old.client_at then
    return null;
  end if;
  new.teacher_id := old.teacher_id;
  new.updated_at := now();
  return new;
end;
$$;

create trigger teachers_touch before update on public.teachers
  for each row execute function public.tsek_touch();

create trigger exams_stamp before insert on public.exams
  for each row execute function public.tsek_stamp();
create trigger exams_newest_wins before update on public.exams
  for each row execute function public.tsek_newest_wins();

create trigger class_lists_stamp before insert on public.class_lists
  for each row execute function public.tsek_stamp();
create trigger class_lists_newest_wins before update on public.class_lists
  for each row execute function public.tsek_newest_wins();

create trigger results_stamp before insert on public.results
  for each row execute function public.tsek_stamp();
create trigger results_newest_wins before update on public.results
  for each row execute function public.tsek_newest_wins();

-- A teacher row appears with the account, so exams can reference it at once.
create function public.tsek_new_teacher() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.teachers (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.tsek_new_teacher();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.teachers enable row level security;
alter table public.exams enable row level security;
alter table public.results enable row level security;
alter table public.class_lists enable row level security;
alter table public.usage enable row level security;

create policy "teachers: own row" on public.teachers
  for select to authenticated using (id = (select auth.uid()));
create policy "teachers: insert own row" on public.teachers
  for insert to authenticated with check (id = (select auth.uid()));
create policy "teachers: update own row" on public.teachers
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "exams: own rows" on public.exams
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "exams: insert own rows" on public.exams
  for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "exams: update own rows" on public.exams
  for update to authenticated using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy "exams: delete own rows" on public.exams
  for delete to authenticated using (teacher_id = (select auth.uid()));

create policy "results: own rows" on public.results
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "results: insert own rows" on public.results
  for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "results: update own rows" on public.results
  for update to authenticated using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy "results: delete own rows" on public.results
  for delete to authenticated using (teacher_id = (select auth.uid()));

create policy "class_lists: own rows" on public.class_lists
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "class_lists: insert own rows" on public.class_lists
  for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "class_lists: update own rows" on public.class_lists
  for update to authenticated using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy "class_lists: delete own rows" on public.class_lists
  for delete to authenticated using (teacher_id = (select auth.uid()));

-- Teachers may see their own count; only the API server changes it.
create policy "usage: own rows" on public.usage
  for select to authenticated using (teacher_id = (select auth.uid()));

revoke all on public.usage from anon, authenticated;
grant select on public.usage to authenticated;
revoke all on public.teachers, public.exams, public.results, public.class_lists from anon;
grant select, insert, update on public.teachers to authenticated;
grant select, insert, update, delete on public.exams, public.results, public.class_lists to authenticated;

-- ---------------------------------------------------------------------------
-- Photo cap (called by the API server with the service role)
-- ---------------------------------------------------------------------------

-- Counts `n` photos against this month's cap. Returns how many are left after
-- counting, or -1 (and counts nothing) when the photos would go over the cap.
create function public.tsek_claim_photos(p_teacher uuid, p_cap integer, p_n integer default 1)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m date := date_trunc('month', now() at time zone 'Asia/Manila')::date;
  used integer;
begin
  if p_n < 1 or p_cap < 0 then
    raise exception 'bad arguments';
  end if;
  insert into public.usage (teacher_id, month, photos_read)
  values (p_teacher, m, 0)
  on conflict (teacher_id, month) do nothing;

  update public.usage
     set photos_read = photos_read + p_n
   where teacher_id = p_teacher and month = m and photos_read + p_n <= p_cap
  returning photos_read into used;

  if used is null then
    return -1;
  end if;
  return p_cap - used;
end;
$$;

-- Gives back photos counted for a read that then failed.
create function public.tsek_refund_photos(p_teacher uuid, p_n integer default 1)
returns void
language sql security definer set search_path = '' as $$
  update public.usage
     set photos_read = greatest(0, photos_read - p_n)
   where teacher_id = p_teacher
     and month = date_trunc('month', now() at time zone 'Asia/Manila')::date;
$$;

revoke all on function public.tsek_claim_photos(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.tsek_refund_photos(uuid, integer) from public, anon, authenticated;
grant execute on function public.tsek_claim_photos(uuid, integer, integer) to service_role;
grant execute on function public.tsek_refund_photos(uuid, integer) to service_role;

-- Tombstones older than 30 days are no longer needed by any phone.
create function public.tsek_purge_tombstones() returns void
language sql security definer set search_path = '' as $$
  delete from public.results where deleted_at < now() - interval '30 days';
  delete from public.exams where deleted_at < now() - interval '30 days';
  delete from public.class_lists where deleted_at < now() - interval '30 days';
$$;

revoke all on function public.tsek_purge_tombstones() from public, anon, authenticated;
grant execute on function public.tsek_purge_tombstones() to service_role;
