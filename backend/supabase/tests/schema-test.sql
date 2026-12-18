-- Checks the migration's promises: each teacher sees only their own rows,
-- the newest edit wins, the photo cap holds, and the anon key gets nothing.
-- Run with run.sh; any failed check stops the run with an error.

\set ON_ERROR_STOP on
\set QUIET on

create schema tests;
\o /dev/null

create function tests.check(ok boolean, what text) returns void
language plpgsql as $$
begin
  if ok is not true then
    raise exception 'FAILED: %', what;
  end if;
  raise notice 'ok - %', what;
end;
$$;

-- Signs in as a teacher for the statements that follow.
create function tests.as_teacher(t uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', t, 'role', 'authenticated')::text, false);
end;
$$;

create function tests.now_ms() returns bigint
language sql as $$ select (extract(epoch from now()) * 1000)::bigint $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
grant usage on schema tests to anon, authenticated, service_role;

-- Two teachers sign up. -----------------------------------------------------
insert into auth.users (id, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', '{"full_name": "Ana Reyes"}'),
  ('22222222-2222-2222-2222-222222222222', '{}');

select tests.check((select name from public.teachers where id = '11111111-1111-1111-1111-111111111111') = 'Ana Reyes',
  'a teacher row appears with the account, named from sign-up');

-- Teacher A writes. --------------------------------------------------------
set role authenticated;
select tests.as_teacher('11111111-1111-1111-1111-111111111111');

insert into public.exams (id, title, items, client_at)
values ('e1', 'Science Q2', '[{"type":"mc","key":"A","pts":1}]', tests.now_ms() - 5000);
select tests.check((select teacher_id from public.exams where id = 'e1') = '11111111-1111-1111-1111-111111111111',
  'an exam is owned by whoever wrote it');

insert into public.results (id, exam_id, name, rows, total, max, client_at)
values ('r1', 'e1', 'Juan', '[{"ans":"A","earned":1}]', 1, 1, tests.now_ms() - 5000);

insert into public.class_lists (id, section, names, client_at)
values ('c1', '6 - Sampaguita', '["Dela Cruz, Juan", "Santos, Ana"]', tests.now_ms() - 5000);
insert into public.class_lists (id, section, names, client_at)
values ('c1', '6 - Sampaguita', '["Old list"]', tests.now_ms() - 9000)
on conflict (teacher_id, id) do update set names = excluded.names, client_at = excluded.client_at;
select tests.check((select jsonb_array_length(names) from public.class_lists where id = 'c1') = 2,
  'an older class list does not overwrite a newer one');

update public.teachers set school = 'Rizal NHS' where id = '11111111-1111-1111-1111-111111111111';
select tests.check((select school from public.teachers) = 'Rizal NHS', 'a teacher can edit their own profile');

-- Newest edit wins. --------------------------------------------------------
insert into public.exams (id, title, client_at) values ('e1', 'Old title', tests.now_ms() - 9000)
on conflict (teacher_id, id) do update set title = excluded.title, client_at = excluded.client_at;
select tests.check((select title from public.exams where id = 'e1') = 'Science Q2',
  'an older edit does not overwrite a newer one');

insert into public.exams (id, title, client_at) values ('e1', 'Science Q2 (final)', tests.now_ms())
on conflict (teacher_id, id) do update set title = excluded.title, client_at = excluded.client_at;
select tests.check((select title from public.exams where id = 'e1') = 'Science Q2 (final)',
  'a newer edit replaces the stored one');

-- A phone clock far ahead is refused.
do $$
begin
  insert into public.exams (id, title, client_at) values ('e9', 'Future', tests.now_ms() + 3 * 86400000);
  raise exception 'FAILED: a write dated days ahead was accepted';
exception when sqlstate '22023' then
  raise notice 'ok - a write dated days ahead is refused';
end $$;

-- A delete is a tombstone; a stale edit does not bring it back.
update public.exams set deleted_at = now(), client_at = tests.now_ms() + 1000 where id = 'e1';
update public.exams set deleted_at = null, title = 'Revived', client_at = tests.now_ms() - 1 where id = 'e1';
select tests.check((select deleted_at is not null and title = 'Science Q2 (final)' from public.exams where id = 'e1'),
  'an edit made before a delete does not undo it');

-- Teacher B cannot see or touch A's rows. ----------------------------------
select tests.as_teacher('22222222-2222-2222-2222-222222222222');

select tests.check((select count(*) from public.exams) = 0, 'another teacher sees none of the exams');
select tests.check((select count(*) from public.results) = 0, 'another teacher sees none of the results');
select tests.check((select count(*) from public.teachers) = 1, 'another teacher sees only their own profile');
select tests.check((select count(*) from public.class_lists) = 0, 'another teacher sees none of the class lists');

update public.exams set title = 'Hacked' where id = 'e1';
delete from public.results where id = 'r1';

do $$
begin
  insert into public.exams (teacher_id, id, title, client_at)
  values ('11111111-1111-1111-1111-111111111111', 'e2', 'Planted', tests.now_ms());
  raise exception 'FAILED: wrote an exam into another teacher''s account';
exception when insufficient_privilege then
  raise notice 'ok - cannot write an exam into another teacher''s account';
end $$;

do $$
begin
  insert into public.results (id, exam_id, name, client_at) values ('r9', 'e1', 'X', tests.now_ms());
  raise exception 'FAILED: attached a result to another teacher''s exam';
exception when foreign_key_violation then
  raise notice 'ok - cannot attach a result to another teacher''s exam';
end $$;

-- Same exam id in two accounts is fine: ids are per teacher.
insert into public.exams (id, title, client_at) values ('e1', 'B''s own e1', tests.now_ms());

do $$
begin
  perform public.tsek_claim_photos('22222222-2222-2222-2222-222222222222', 1000000, 1);
  raise exception 'FAILED: a teacher could raise their own photo cap';
exception when insufficient_privilege then
  raise notice 'ok - a teacher cannot call the photo counter';
end $$;

do $$
begin
  insert into public.usage (teacher_id, month, photos_read)
  values ('22222222-2222-2222-2222-222222222222', date_trunc('month', now())::date, 0);
  raise exception 'FAILED: a teacher wrote their own usage row';
exception when insufficient_privilege then
  raise notice 'ok - a teacher cannot write their usage row';
end $$;

reset role;
select tests.check((select title from public.exams where id = 'e1' and teacher_id = '11111111-1111-1111-1111-111111111111') = 'Science Q2 (final)',
  'another teacher''s update changed nothing');
select tests.check((select count(*) from public.results where id = 'r1') = 1,
  'another teacher''s delete removed nothing');

-- The anon key gets nothing. -----------------------------------------------
set role anon;
do $$
begin
  perform count(*) from public.exams;
  raise exception 'FAILED: the anon key can read exams';
exception when insufficient_privilege then
  raise notice 'ok - the anon key cannot read exams';
end $$;
do $$
begin
  perform count(*) from public.class_lists;
  raise exception 'FAILED: the anon key can read class lists';
exception when insufficient_privilege then
  raise notice 'ok - the anon key cannot read class lists';
end $$;
do $$
begin
  perform count(*) from public.usage;
  raise exception 'FAILED: the anon key can read usage';
exception when insufficient_privilege then
  raise notice 'ok - the anon key cannot read usage';
end $$;
reset role;

-- Photo cap, as the API server. --------------------------------------------
set role service_role;
select tests.check(public.tsek_claim_photos('11111111-1111-1111-1111-111111111111', 3, 2) = 1, 'two of three photos counted, one left');
select tests.check(public.tsek_claim_photos('11111111-1111-1111-1111-111111111111', 3, 2) = -1, 'two more would go over the cap: refused');
select tests.check((select photos_read from public.usage where teacher_id = '11111111-1111-1111-1111-111111111111') = 2,
  'a refused claim counts nothing');
select tests.check(public.tsek_claim_photos('11111111-1111-1111-1111-111111111111', 3, 1) = 0, 'the last photo fits exactly');
select public.tsek_refund_photos('11111111-1111-1111-1111-111111111111', 1);
select tests.check((select photos_read from public.usage where teacher_id = '11111111-1111-1111-1111-111111111111') = 2,
  'a failed read is given back');
select public.tsek_refund_photos('11111111-1111-1111-1111-111111111111', 50);
select tests.check((select photos_read from public.usage where teacher_id = '11111111-1111-1111-1111-111111111111') = 0,
  'a refund never goes below zero');
reset role;

set role authenticated;
select tests.as_teacher('11111111-1111-1111-1111-111111111111');
select tests.check((select count(*) from public.usage) = 1, 'a teacher can see their own usage');
reset role;

-- Old tombstones are purged; their results go with them. -------------------
update public.exams set deleted_at = now() - interval '31 days' where id = 'e1' and teacher_id = '11111111-1111-1111-1111-111111111111';
set role service_role;
select public.tsek_purge_tombstones();
reset role;
select tests.check((select count(*) from public.exams where teacher_id = '11111111-1111-1111-1111-111111111111') = 0,
  'a tombstone older than 30 days is purged');
select tests.check((select count(*) from public.results where teacher_id = '11111111-1111-1111-1111-111111111111') = 0,
  'the purged exam''s results go with it');
select tests.check((select count(*) from public.exams where teacher_id = '22222222-2222-2222-2222-222222222222') = 1,
  'the other teacher''s exam is untouched');

-- Deleting the account removes everything. ---------------------------------
delete from auth.users where id = '22222222-2222-2222-2222-222222222222';
select tests.check((select count(*) from public.exams where teacher_id = '22222222-2222-2222-2222-222222222222') = 0,
  'deleting an account deletes its exams');
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select tests.check((select count(*) from public.class_lists) = 0,
  'deleting an account deletes its class lists');

\echo 'All schema checks passed.'
