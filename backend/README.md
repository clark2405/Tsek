# Backend

Tsek's database setup and its API server. See
[`documents/PLAN.md`](../documents/PLAN.md), Phase 3.

## Database: `supabase/`

Supabase (Postgres and Auth). The browser reads and writes exams, results and class lists
straight to these tables with the anon key and the teacher's session;
row-level security keeps every teacher to their own rows. Only photo reading
goes through the API server.

| Table | What it holds |
|---|---|
| `teachers` | The profile from onboarding. A row appears by itself when an account is made. |
| `exams` | One row per exam, with the answer key as `items` (the same JSON the app uses). |
| `results` | One row per checked paper, with the per-item `rows`. |
| `class_lists` | One row per section: the learners' names, for matching names on papers. |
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

## API: `src/`

Hono on Node, in TypeScript. The browser does everything else straight with
Supabase; this server only makes the Claude calls (reading papers and drafting
remedial quizzes), because those need the Claude API key and are counted
against each teacher's monthly photos.

| Route | What it does |
|---|---|
| `GET /health` | Answers `{ "ok": true }`. |
| `GET /usage` | This month's photos: `{ used, cap, left }`. |
| `POST /read-sheet` | Reads one paper and answers in the app's `SheetReadOutput` shape, plus `problems` (item numbers missing or given twice) and `left`. |
| `POST /remedial` | Drafts new items on the competencies of the items a class found hardest: `{ items, left }`, items in the app's `ExamItem` shape. Counts as one photo. |

`POST /read-sheet` takes the teacher's Supabase access token
(`Authorization: Bearer …`) and one of:

- `{ "mode": "boxes", "items": [...], "boxes": [{ "n": 3, "image": "data:image/jpeg;base64,…" }], "name": "data:…" }`:
  the written boxes cut from a Tsek sheet (bubbles are read on the phone).
  Counts as one photo.
- `{ "mode": "photo", "items": [...], "pages": ["data:image/jpeg;base64,…"] }`:
  up to four pages of any paper. Counts one photo per page.

The server writes the prompt itself from the items (the rules are in
[`agents/sheet-reader.md`](../agents/sheet-reader.md)), so the key can only be
used to read papers. Claude (`claude-opus-5-5`) answers in a fixed JSON schema;
the server then checks one answer per item, keeps essay scores within the
item's points, and marks unsure, missing or doubled answers as unclear for the
teacher to confirm.

`POST /remedial` takes `{ "subject", "title", "count": 3–20, "items": [{ "type", "q", "key", "choices", "competency", "percent" }] }`
(up to 20 hard items; `percent` is the share of the class that got it right).
No names or papers are sent. Claude answers in a fixed schema; the server
keeps only items with a usable key (a letter for multiple choice, T or F, or a
written answer) and at most `count`. The teacher edits them before printing.

What can go wrong, and what the app is told (both POST routes):

| Status | `error` | When | Photo counted? |
|---|---|---|---|
| 400 | `bad_request` | Not a JPEG/PNG/WebP, too many pages, boxes that don't match the items | no |
| 401 | `signed_out` | Missing or expired token | no |
| 403 | `monthly_limit` | The teacher has used this month's photos (`PHOTO_CAP`, default 200) | no |
| 413 | `too_big` | The request is over 14 MB | no |
| 422 | `unreadable` | Claude could not or would not read it | given back |
| 429 | `slow_down` | Over 40 reads in 10 minutes, or 2 already running (`Retry-After`) | no |
| 503 | `busy` | Claude is overloaded or unreachable after the SDK's retries (`Retry-After`) | given back |
| 502 | `server_error` | Anything else; the detail is logged, not shown | given back |

Pictures are read once and never saved; logs hold only ids and error text.
The rate limit is kept in memory, which is right for one server; with several,
move it to the database.

### Run it

```
cd backend
cp .env.example .env    # fill in the keys; never commit .env
npm install
npm run build && node --env-file=.env dist/server.js
```

`npm test` runs the route and reader tests with fakes in place of Claude and
Supabase. `npm run build` writes `dist/` for `npm start` on a host.
