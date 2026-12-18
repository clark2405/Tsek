/**
 * Starts the API. Settings come from the environment (see .env.example):
 * the Claude API key and the Supabase service role key never leave this server.
 */
import Anthropic from '@anthropic-ai/sdk';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { readWithClaude } from './claude.ts';
import { rateLimiter } from './limits.ts';
import { draftRemedial } from './remedial.ts';
import { serviceClient, supabaseDeps } from './supabase.ts';

function need(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Missing ${name}. See backend/.env.example.`);
    process.exit(1);
  }
  return v;
}

// The Anthropic client reads ANTHROPIC_API_KEY itself; check it is there.
need('ANTHROPIC_API_KEY');
const claude = new Anthropic({ timeout: 120_000, maxRetries: 2 });
const db = serviceClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'));

const app = createApp({
  ...supabaseDeps(db),
  read: (req) => readWithClaude(claude, req),
  remedial: (req) => draftRemedial(claude, req),
  limiter: rateLimiter({ perWindow: 40, windowMs: 10 * 60_000, atOnce: 2 }),
  cap: Number(process.env.PHOTO_CAP) || 200,
  allowedOrigins: need('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean),
  // Logs never hold pictures or answers: only ids and error text.
  log: (msg, extra) => console.error(JSON.stringify({ msg, ...extra })),
});

const port = Number(process.env.PORT) || 8787;
serve({ fetch: app.fetch, port }, () => console.log(`Tsek API on :${port}`));
