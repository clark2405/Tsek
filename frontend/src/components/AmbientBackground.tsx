export type AmbientVariant = 'home' | 'exam' | 'landing' | 'auth' | 'onboarding';

/**
 * The page behind every screen: faint ruled lines and a red margin, like a
 * pad of test paper. The variant is kept for callers; the paper is the same.
 */
export function AmbientBackground({ variant = 'home' }: { variant?: AmbientVariant }) {
  return <div className="amb" data-variant={variant} aria-hidden="true" />;
}
