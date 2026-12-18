import React from 'react';

export type IconName =
  | 'plus'
  | 'chevronRight'
  | 'chevronLeft'
  | 'close'
  | 'check'
  | 'trash'
  | 'camera'
  | 'image'
  | 'edit'
  | 'sheet'
  | 'download'
  | 'copy'
  | 'print'
  | 'keyboard'
  | 'cloud'
  | 'user'
  | 'logout'
  | 'sun'
  | 'moon';

const PATHS: Record<IconName, React.ReactNode> = {
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  chevronRight: <path d="M9.5 6l6 6-6 6" />,
  chevronLeft: <path d="M14.5 6l-6 6 6 6" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  check: <path d="M5 12.5 10 17.5 19.5 7" />,
  trash: (
    <path d="M5.5 7.5h13M9 7.5V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1.5M7 7.5 7.7 19a1 1 0 0 0 1 .9h6.6a1 1 0 0 0 1-.9L17 7.5M10.5 10.5v6M13.5 10.5v6" />
  ),
  camera: (
    <>
      <path d="M4.5 8.5a1 1 0 0 1 1-1h2l1.2-1.6a1 1 0 0 1 .8-.4h3a1 1 0 0 1 .8.4l1.2 1.6h2a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1Z" />
      <circle cx="11" cy="12.5" r="2.8" />
    </>
  ),
  image: (
    <>
      <path d="M4.5 6.5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="M5 16.5 9.5 12l2.5 2.4L15 11l4 4.2" />
    </>
  ),
  edit: <path d="M14.5 5.5 18.5 9.5 9 19l-4.5 1 1-4.5 9-10ZM13 7l4 4" />,
  sheet: (
    <>
      <path d="M7 4.5h7.5L18 8v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z" />
      <path d="M9 11h6M9 14.3h6M9 17.6h3.5" />
    </>
  ),
  print: (
    <path d="M7.5 9V4.5h9V9M7.5 16.5h-2a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-2M7.5 14h9v5.5h-9z" />
  ),
  download: <path d="M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5.5 19.5h13" />,
  copy: (
    <>
      <path d="M9 9h9.5a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1Z" />
      <path d="M15 6.5V5.5a1 1 0 0 0-1-1H5.5a1 1 0 0 0-1 1V14a1 1 0 0 0 1 1h1" />
    </>
  ),
  keyboard: (
    <>
      <path d="M3.5 7.5a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1Z" />
      <path d="M7 10.5h.01M10.3 10.5h.01M13.6 10.5h.01M17 10.5h.01M8 14h8" />
    </>
  ),
  cloud: <path d="M7.5 18h9.5a3.5 3.5 0 0 0 .4-7A5.5 5.5 0 0 0 6.8 10 4 4 0 0 0 7.5 18Z" />,
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
    </>
  ),
  logout: (
    <>
      <path d="M9 4.5H6a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 6 19.5h3" />
      <path d="M16 15.5 19.5 12 16 8.5M19.5 12H9.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A7.5 7.5 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5Z" />,
};

export interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  color?: string;
}

export function Icon({ name, size = 20, strokeWidth = 2.2, color = 'currentColor' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export type ArtName = 'papers' | 'hourglass' | 'camera';

/** Small paper-and-ink drawings for empty states. They stay paper-white in dark mode. */
export function Art({ name }: { name: ArtName }) {
  if (name === 'papers') {
    return (
      <svg width="64" height="64" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7.2 6.2 16 4.8l1.9 12.6-8.8 1.4Z" fill="#E9E8E1" />
        <path d="M5 5h9.5L18 8.5V20H5Z" fill="#FFFFFF" stroke="#12142B" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M14.5 5v3.5H18" fill="#F6F5F0" stroke="#12142B" strokeWidth="1.1" strokeLinejoin="round" />
        <rect x="6.3" y="6.3" width="1.4" height="1.4" fill="#12142B" />
        <circle cx="8.2" cy="11.2" r="1" fill="#12142B" />
        <circle cx="8.2" cy="14.6" r="1" fill="none" stroke="#12142B" strokeWidth=".8" />
        <path d="M10.4 11.2h4.6M10.4 14.6h3.4" stroke="#DCE4F3" strokeWidth="1.1" strokeLinecap="round" />
        <path
          d="M12.6 17.2l1.7 1.8 3.9-4.6"
          fill="none"
          stroke="#E0301E"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === 'hourglass') {
    return (
      <svg width="64" height="64" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 4h10M7 20h10" stroke="#12142B" strokeWidth="2" strokeLinecap="round" />
        <path
          d="M8 4.5c0 4 4 5.5 4 7.5s-4 3.5-4 7.5h8c0-4-4-5.5-4-7.5s4-3.5 4-7.5Z"
          fill="#FFFFFF"
          stroke="#12142B"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M9.6 19.3c.4-2 2.4-2.9 2.4-4.1 0 1.2 2 2.1 2.4 4.1Z" fill="#E4FF3C" stroke="#12142B" strokeWidth=".6" />
        <path d="M10 7.2h4c-.4 1-1.4 1.8-2 2.6-.6-.8-1.6-1.6-2-2.6Z" fill="#E4FF3C" stroke="#12142B" strokeWidth=".6" />
      </svg>
    );
  }
  return (
    <svg width="64" height="64" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3.5 8.5a1.5 1.5 0 0 1 1.5-1.5h2.3l1.3-1.8a1 1 0 0 1 .8-.4h4.2a1 1 0 0 1 .8.4l1.3 1.8H19a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5Z"
        fill="#12142B"
        stroke="#12142B"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12.8" r="3.6" fill="#F6F5F0" stroke="#F6F5F0" strokeWidth="1.2" />
      <circle cx="12" cy="12.8" r="1.8" fill="#E4FF3C" stroke="#12142B" strokeWidth=".7" />
      <circle cx="17.6" cy="9.6" r=".8" fill="#E0301E" />
    </svg>
  );
}
