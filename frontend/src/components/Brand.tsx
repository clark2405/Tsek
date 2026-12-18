interface TsekMarkProps {
  size?: number;
  className?: string;
  animated?: boolean;
  title?: string;
}

/**
 * Tsek's app icon, in Tinta colours:
 * 1. An ink tile
 * 2. Top-left corner square (from the printed Tsek sheet)
 * 3. An answer bubble, broken through by a highlighter check
 */
export function TsekMark({
  size = 36,
  className = '',
  animated = false,
  title,
}: TsekMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className ? `brandMarkSvg ${className}` : 'brandMarkSvg'}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#12142B" />

      {/* Top-left sheet registration fiducial */}
      <rect x="11.5" y="11.5" width="7.5" height="7.5" fill="#F6F5F0" />

      {/* Open OMR answer bubble ring */}
      <path
        d="M 46.2 38.1 A 14.5 14.5 0 1 1 32 20.6"
        stroke="#F6F5F0"
        strokeOpacity="0.5"
        strokeWidth="3.6"
        strokeLinecap="round"
      />

      {/* Breakout check breaking out of the bubble upper-right */}
      <path
        className={animated ? 'startupPath' : undefined}
        d="M 23.2 34.8 L 29.6 41.2 L 51.2 17.5"
        stroke="#E4FF3C"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface TsekWordmarkProps {
  /** Cap height, roughly: the font size in pixels. */
  height?: number;
  className?: string;
  /** Kept for older callers: the check is always there. */
  showTick?: boolean;
  /** Text after the check, as in "tsek✓na.". */
  tail?: string;
}

/** The wordmark: "tsek" in Bricolage Grotesque, with the red-pen check. */
export function TsekWordmark({ height = 22, className = '', tail = '' }: TsekWordmarkProps) {
  return (
    <span
      className={className ? `brandWordmark ${className}` : 'brandWordmark'}
      style={{ fontSize: Math.round(height * 1.3) }}
      aria-hidden="true"
    >
      tsek<span className="tick">✓</span>
      {tail}
    </span>
  );
}

interface TsekLogoProps {
  /** Kept for older callers; the lockup is the wordmark alone. */
  markSize?: number;
  wordmarkHeight?: number;
  className?: string;
}

/** The brand lockup used in headers: the wordmark, with a name for screen readers. */
export function TsekLogo({ wordmarkHeight = 21, className = '' }: TsekLogoProps) {
  return (
    <span className={className ? `brandLockup ${className}` : 'brandLockup'}>
      <TsekWordmark height={wordmarkHeight} />
      <span className="visually-hidden">Tsek</span>
    </span>
  );
}
