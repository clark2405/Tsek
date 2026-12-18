/**
 * Per-teacher limits on reading, kept in memory. Enough for one server; with
 * several, move this to the database or a shared store.
 */
export interface RateLimiter {
  /** Starts a read for `key`, or says how many seconds to wait. */
  take(key: string): { ok: true; done: () => void } | { ok: false; retryAfter: number };
}

export function rateLimiter(opts: {
  /** Reads allowed per window. */
  perWindow: number;
  windowMs: number;
  /** Reads one teacher may have running at once. */
  atOnce: number;
  now?: () => number;
}): RateLimiter {
  const now = opts.now ?? Date.now;
  const starts = new Map<string, number[]>();
  const running = new Map<string, number>();
  return {
    take(key) {
      const t = now();
      const recent = (starts.get(key) ?? []).filter((s) => s > t - opts.windowMs);
      if ((running.get(key) ?? 0) >= opts.atOnce) {
        starts.set(key, recent);
        return { ok: false, retryAfter: 5 };
      }
      if (recent.length >= opts.perWindow) {
        starts.set(key, recent);
        return { ok: false, retryAfter: Math.max(1, Math.ceil((recent[0]! + opts.windowMs - t) / 1000)) };
      }
      recent.push(t);
      starts.set(key, recent);
      running.set(key, (running.get(key) ?? 0) + 1);
      let finished = false;
      return {
        ok: true,
        done: () => {
          if (finished) return;
          finished = true;
          const left = (running.get(key) ?? 1) - 1;
          if (left > 0) running.set(key, left);
          else running.delete(key);
        },
      };
    },
  };
}
