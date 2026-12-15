export type AmbientVariant = 'home' | 'exam' | 'landing' | 'auth' | 'onboarding';

const BLOBS: Record<AmbientVariant, ReadonlyArray<readonly [string, number, number, number]>> = {
  home: [
    ['var(--accentS)', 360, -120, -80],
    ['var(--sand)', 300, 62, 18],
    ['var(--warm)', 420, -10, 62],
  ],
  exam: [
    ['var(--sand)', 340, 60, -12],
    ['var(--accentS)', 300, -130, 30],
    ['var(--warm)', 400, 40, 70],
  ],
  landing: [
    ['var(--accentS)', 420, 68, -60],
    ['var(--sand)', 360, -80, 28],
    ['var(--warm)', 460, 20, 66],
  ],
  auth: [
    ['var(--accentS)', 340, -90, -40],
    ['var(--sand)', 320, 58, 45],
    ['var(--warm)', 380, 10, 72],
  ],
  onboarding: [
    ['var(--mint)', 320, 64, -40],
    ['var(--accentS)', 310, -100, 28],
    ['var(--warm)', 420, 28, 70],
  ],
};

export function AmbientBackground({ variant = 'home' }: { variant?: AmbientVariant }) {
  const spots = BLOBS[variant] || BLOBS.home;
  return (
    <div className="amb" aria-hidden="true">
      {spots.map(([bg, sz, l, t], k) => (
        <i
          key={k}
          style={{
            background: bg,
            width: `${sz}px`,
            height: `${sz}px`,
            left: l < 0 ? `${l}px` : `${l}%`,
            top: t < 0 ? `${t}px` : `${t}%`,
            animationDelay: `${-k * 3}s`,
          }}
        />
      ))}
    </div>
  );
}
