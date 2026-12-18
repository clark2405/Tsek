/**
 * What photo checking can do in this build.
 *
 * Shaded bubbles on a printed Tsek sheet are read on the device (core/omr.ts),
 * with no server. Written answers and other paper are read by Claude through
 * the backend's POST /read-sheet, which needs Tsek's server (VITE_API_URL) and
 * Supabase accounts; without them, teachers type those from the pictures Tsek
 * cuts out. Inside a Claude artifact, the host reads them, whatever this says.
 *
 * Only build settings decide this, so prerendered pages match the app.
 */
import { isSupabaseConfigured } from './supabase';

export const BUBBLE_READING_LIVE = true;
export const HANDWRITING_READING_LIVE =
  Boolean(((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim()) && isSupabaseConfigured;
