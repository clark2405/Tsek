import { describe, expect, it } from 'vitest';
import {
  CLEAR_MS,
  HOLD_MS,
  moved,
  STACK_START,
  stackStep,
  stackTaken,
  type Found,
  type StackState,
} from '../stackMode';

const at = (dx = 0, dy = 0) => [
  { x: 100 + dx, y: 100 + dy },
  { x: 500 + dx, y: 100 + dy },
  { x: 500 + dx, y: 650 + dy },
  { x: 100 + dx, y: 650 + dy },
];
const sheet = (dx = 0, dy = 0): Found => ({ corners: at(dx, dy), sameExam: true });

function run(frames: Array<[number, Found]>, s: StackState = STACK_START) {
  const out: Array<{ capture: boolean; hint: string }> = [];
  for (const [t, f] of frames) {
    const r = stackStep(s, f, t);
    s = r.state;
    out.push({ capture: r.capture, hint: r.hint });
  }
  return { s, out };
}

describe('stack mode', () => {
  it('measures movement against the sheet size', () => {
    expect(moved(at(), at())).toBe(0);
    expect(moved(at(), at(6.8, 0))).toBeCloseTo(6.8 / Math.hypot(400, 550), 5);
  });

  it('takes a sheet once it has been still long enough, once', () => {
    const frames: Array<[number, Found]> = [];
    for (let t = 0; t <= 1500; t += 300) frames.push([t, sheet(t % 2 ? 1 : 0)]);
    const { out } = run(frames);
    expect(out.filter((o) => o.capture)).toHaveLength(1);
    // Still from the 2nd frame (t=300); taken at the first frame 700 ms later.
    expect(out.findIndex((o) => o.capture)).toBe(Math.ceil((300 + HOLD_MS) / 300));
    expect(out.at(-1)!.hint).toBe('next');
  });

  it('waits while the sheet moves', () => {
    const frames: Array<[number, Found]> = [];
    for (let t = 0; t <= 3000; t += 300) frames.push([t, sheet(t / 10, 0)]);
    const { out } = run(frames);
    expect(out.some((o) => o.capture)).toBe(false);
    expect(out.at(-1)!.hint).toBe('hold');
  });

  it('says so for a sheet of another exam, and never takes it', () => {
    const other: Found = { corners: at(), sameExam: false };
    const { out } = run([0, 300, 600, 900, 1200].map((t) => [t, other]));
    expect(out.every((o) => !o.capture && o.hint === 'other')).toBe(true);
  });

  it('takes the next sheet only after the last one left the frame', () => {
    let s = stackTaken(0);
    // The same sheet stays: nothing is taken, however long.
    for (let t = 300; t <= 3000; t += 300) {
      const r = stackStep(s, sheet(), t);
      expect(r.capture).toBe(false);
      s = r.state;
    }
    // A short gap (a hand passing) isn't enough.
    s = stackStep(s, null, 3100).state;
    expect(s.phase).toBe('wait-clear');
    s = stackStep(s, null, 3100 + CLEAR_MS).state;
    expect(s.phase).toBe('search');
    const { out } = run(
      [0, 300, 600, 900, 1200, 1500].map((t) => [4000 + t, sheet()]),
      s
    );
    expect(out.filter((o) => o.capture)).toHaveLength(1);
  });

  it('starts over when the sheet is lost', () => {
    const r = stackStep({ phase: 'search', last: at(), stillSince: 0, seenAt: 0 }, null, 650);
    expect(r.state).toEqual(STACK_START);
    expect(r.hint).toBe('show');
  });
});
