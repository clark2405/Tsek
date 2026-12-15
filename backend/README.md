# Backend

Not built yet. This folder will hold Tsek's API server and database setup.

Planned (see [`documents/PLAN.md`](../documents/PLAN.md), Phase 3):

- **API:** Hono on Node, in TypeScript. `POST /read-sheet` sends an answer-sheet
  photo to Claude with the prompt in [`agents/`](../agents/). The Claude API key
  stays here and never reaches the browser.
- **Database and accounts:** Supabase (Postgres and Auth). Tables, row-level
  security policies and migrations will go in `supabase/`.
