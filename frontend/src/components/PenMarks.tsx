/** Red-pen marks drawn the way a teacher marks a paper. */

export function PenCheck({ delay = 0, size = 26 }: { delay?: number; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
      <path className="penStroke" pathLength={100} style={{ animationDelay: `${delay}s` }} d="M4 13 L10 19 L21 5" />
    </svg>
  );
}

export function PenCross({ delay = 0, size = 26 }: { delay?: number; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
      <path className="penStroke" pathLength={100} style={{ animationDelay: `${delay}s` }} d="M5 5 L19 19 M19 5 L5 19" />
    </svg>
  );
}

/** A loose loop drawn around a score. */
export function PenRing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 190 90" className={`penRing ${className}`.trim()}>
      <path pathLength={100} d="M24 50 C18 18 84 6 136 10 C180 14 186 40 176 60 C162 84 94 86 52 80 C22 76 10 56 32 32" />
    </svg>
  );
}
