// Stack mode: the camera stays open and takes each sheet by itself once the
// sheet's 4 corners are in view and the page has stopped moving. Then it waits
// for that sheet to leave the frame before it takes the next one.
//
// This file is only the deciding part, so it can be tested without a camera.

import type { Pt } from '../core/sheetLayout';

export type Found = { corners: Pt[]; sameExam: boolean } | null;

export type StackHint = 'show' | 'other' | 'hold' | 'next';

export interface StackState {
  phase: 'search' | 'wait-clear';
  /** Corners in the last frame, while the sheet is being held still. */
  last: Pt[] | null;
  /** When the sheet stopped moving (ms), or null while it moves. */
  stillSince: number | null;
  /** When the sheet was last seen while waiting for it to leave (ms). */
  seenAt: number;
}

/** How still is still: corners move less than this share of the sheet's size. */
export const STILL_SHARE = 0.015;
/** How long the sheet must stay still before it is taken (ms). */
export const HOLD_MS = 700;
/** How long without a sheet in view before the next one can be taken (ms). */
export const CLEAR_MS = 400;

export const STACK_START: StackState = { phase: 'search', last: null, stillSince: null, seenAt: 0 };

export const STACK_HINTS: Record<StackHint, string> = {
  show: 'Show a sheet with all 4 corners',
  other: 'This sheet is for another exam',
  hold: 'Hold still…',
  next: 'Got it. Put the next sheet down',
};

function size(c: Pt[]): number {
  return Math.max(
    Math.hypot(c[2]!.x - c[0]!.x, c[2]!.y - c[0]!.y),
    Math.hypot(c[3]!.x - c[1]!.x, c[3]!.y - c[1]!.y)
  );
}

/** The furthest any corner moved, as a share of the sheet's size. */
export function moved(a: Pt[], b: Pt[]): number {
  const L = Math.max(1, size(b));
  let most = 0;
  for (let i = 0; i < 4; i++)
    most = Math.max(most, Math.hypot(a[i]!.x - b[i]!.x, a[i]!.y - b[i]!.y));
  return most / L;
}

/**
 * One camera frame. Returns the next state, whether to take the photo now,
 * and what to tell the teacher.
 */
export function stackStep(
  s: StackState,
  found: Found,
  now: number
): { state: StackState; capture: boolean; hint: StackHint } {
  if (s.phase === 'wait-clear') {
    // The sheet just taken is still there (or another one is already down).
    if (found) return { state: { ...s, seenAt: now }, capture: false, hint: 'next' };
    if (now - s.seenAt < CLEAR_MS) return { state: s, capture: false, hint: 'next' };
    return { state: STACK_START, capture: false, hint: 'show' };
  }

  if (!found) return { state: STACK_START, capture: false, hint: 'show' };
  if (!found.sameExam) return { state: STACK_START, capture: false, hint: 'other' };

  const still = s.last !== null && moved(s.last, found.corners) < STILL_SHARE;
  const stillSince = still ? (s.stillSince ?? now) : null;
  if (stillSince !== null && now - stillSince >= HOLD_MS) {
    return {
      state: { phase: 'wait-clear', last: null, stillSince: null, seenAt: now },
      capture: true,
      hint: 'next',
    };
  }
  return {
    state: { phase: 'search', last: found.corners, stillSince, seenAt: 0 },
    capture: false,
    hint: 'hold',
  };
}

/** After a photo taken by hand: wait for that sheet to leave, as after an automatic one. */
export function stackTaken(now: number): StackState {
  return { phase: 'wait-clear', last: null, stillSince: null, seenAt: now };
}
