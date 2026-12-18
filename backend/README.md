# Backend

Tsek's database setup and (soon) its API server. See
[`documents/PLAN.md`](../documents/PLAN.md), Phase 3.

## Database: `supabase/`

Supabase (Postgres and Auth). The browser reads and writes exams and results
straight to these tables with the anon key and the teacher's session;
row-level security keeps every teacher to their own rows. Only photo reading
goes through the API server.

| Table | What it holds |
|---|---|
| `teachers` | The profile from onboarding. A row appears by itself when an account is made. |
| `exams` | One row per exam, with the answer key as `items` (the same JSON the app uses). |
| `results` | One row per checked paper, with the per-item `rows`. |
| `usage` | Photos read by Claude per teacher per month (Manila time). Read-only to teachers. |

How syncing works with it:

- Ids are made on the phone, so an exam made offline keeps its id when it is
  sent. Ids are per teacher: two teachers can both have an `e1`.
- `client_at` is when the change was made on the phone, in milliseconds. A
  write older than what is stored is ignored, so the newest edit wins whichever
  phone sends it last. A time more than a day ahead is refused.
- A delete sets `deleted_at` so other phones hear about it. `tsek_purge_tombstones()`
  removes deletes older than 30 days; schedule it daily (Supabase: Database →
  Cron) once the project is live.
- Deleting an account deletes everything it owns.

Photo cap: the API server calls `tsek_claim_photos(teacher, cap, n)` with the
service role before reading, and `tsek_refund_photos` if the read then fails.
Teachers cannot call either.

### Apply it

With the [Supabase CLI](https://supabase.com/docs/guides/cli) linked to the
project: `supabase db push`. Or paste the file in `supabase/migrations/` into
the project's SQL editor.

### Test it

`supabase/tests/run.sh` loads a small stand-in for Supabase's roles and
`auth` schema into a fresh database on any Postgres 15+ server, applies the
migrations and runs the checks in `schema-test.sql` (who can see what, newest
edit wins, the photo cap). Point it at a server with `PGHOST`, `PGPORT` and
`PGUSER` (a superuser). CI runs it on every pull request.

## API (next)

Hono on Node, in TypeScript. `POST /read-sheet` sends the written answers on a
sheet to Claude with the prompt in [`agents/`](../agents/). The Claude API key
and the Supabase service role key stay on the server and never reach the
browser.
