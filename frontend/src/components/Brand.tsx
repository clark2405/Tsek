import { useId } from 'react';

interface TsekMarkProps {
  size?: number;
  className?: string;
  animated?: boolean;
  title?: string;
}

/**
 * Tsek optical-mark glyph:
 * 1. Coral rounded square tile with subtle warm gradient
 * 2. Top-left registration fiducial (from Tsek's printable A4 sheet)
 * 3. Open OMR answer bubble broken through by a crisp checkmark
 */
export function TsekMark({
  size = 36,
  className = '',
  animated = false,
  title,
}: TsekMarkProps) {
  const rawId = useId().replace(/:/g, '');
  const gradId = `tsek-grad-${rawId}`;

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
      <defs>
        <linearGradient id={gradId} x1="6" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF7256" />
          <stop offset="100%" stopColor="#F0472B" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${gradId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="15.25"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.5"
      />

      {/* Top-left sheet registration fiducial */}
      <rect x="11.5" y="11.5" width="7.5" height="7.5" rx="2.2" fill="#FFFBF5" fillOpacity="0.92" />

      {/* Open OMR answer bubble ring */}
      <path
        d="M 46.2 38.1 A 14.5 14.5 0 1 1 32 20.6"
        stroke="#FFFBF5"
        strokeOpacity="0.34"
        strokeWidth="3.6"
        strokeLinecap="round"
      />

      {/* Breakout check breaking out of the bubble upper-right */}
      <path
        className={animated ? 'startupPath' : undefined}
        d="M 23.2 34.8 L 29.6 41.2 L 51.2 17.5"
        stroke="#FFFBF5"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface TsekWordmarkProps {
  height?: number;
  className?: string;
  showTick?: boolean;
}

/**
 * Bespoke geometric vector wordmark for "Tsek" in currentColor
 * with an optional coral superscript check accent.
 */
export function TsekWordmark({
  height = 22,
  className = '',
  showTick = false,
}: TsekWordmarkProps) {
  const rawId = useId().replace(/:/g, '');
  const kClipId = `tsek-k-${rawId}`;
  const viewWidth = showTick ? 156 : 132;
  const width = Math.round((height * viewWidth) / 48);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${viewWidth} 48`}
      fill="none"
      className={className ? `brandWordmark ${className}` : 'brandWordmark'}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={kClipId}>
          <rect x="106.8" y="16" width="25" height="24" />
        </clipPath>
      </defs>

      {/* T */}
      <path
        d="M 2 8 L 32 8 L 32 14.4 L 20.6 14.4 L 20.6 40 L 13.4 40 L 13.4 14.4 L 2 14.4 Z"
        fill="currentColor"
      />

      {/* s */}
      <path
        d="M 57.2 22.6 C 56.2 19.6 52.5 19.0 48.0 19.0 C 42.2 19.0 39.0 21.0 39.0 23.8 C 39.0 26.8 42.5 27.6 48.2 28.6 C 54.5 29.7 58.2 30.8 58.2 34.4 C 58.2 37.6 54.0 38.2 48.0 38.2 C 42.6 38.2 39.2 37.0 38.0 34.0"
        stroke="currentColor"
        strokeWidth="6.0"
        strokeLinecap="butt"
      />

      {/* e */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M 95.5 30.6 L 95.5 28.0 C 95.5 20.5 89.4 16.0 80.5 16.0 C 71.5 16.0 65.5 21.0 65.5 28.6 C 65.5 36.4 71.5 41.2 80.8 41.2 C 87.6 41.2 92.6 38.6 94.8 34.4 L 88.6 32.8 C 87.0 34.8 84.4 35.8 81.0 35.8 C 75.8 35.8 72.8 33.6 72.4 30.6 L 95.5 30.6 Z M 72.4 25.8 C 73.0 22.8 76.0 21.2 80.5 21.2 C 85.2 21.2 88.2 22.8 88.8 25.8 Z"
        fill="currentColor"
      />

      {/* k */}
      <rect x="100" y="8" width="7" height="32" fill="currentColor" />
      <g clipPath={`url(#${kClipId})`} fill="currentColor">
        <path d="M 128.0 17.0 L 119.2 17.0 L 106.5 29.5 L 111.8 33.2 Z" />
        <path d="M 114.6 25.0 L 129.4 40.0 L 120.8 40.0 L 109.6 28.6 Z" />
      </g>

      {showTick ? (
        <path
          d="M 134.5 18.2 L 139.2 23.0 L 151.0 10.6"
          stroke="#FF5A3C"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

interface TsekLogoProps {
  markSize?: number;
  wordmarkHeight?: number;
  className?: string;
}

/**
 * Horizontal brand lockup combining the Tsek optical-mark glyph and bespoke wordmark.
 */
export function TsekLogo({
  markSize = 34,
  wordmarkHeight = 21,
  className = '',
}: TsekLogoProps) {
  return (
    <span className={className ? `brandLockup ${className}` : 'brandLockup'}>
      <TsekMark size={markSize} />
      <TsekWordmark height={wordmarkHeight} />
      <span className="visually-hidden">Tsek</span>
    </span>
  );
}
