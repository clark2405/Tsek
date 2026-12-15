import React from 'react';

const TINTS = ['var(--accentS)', 'var(--sand)', 'var(--mint)', 'var(--warm)', 'var(--grave)'];

export function tintFor(name: string): string {
  let h = 0;
  for (const c of String(name)) {
    h = (h * 31 + c.charCodeAt(0)) >>> 0;
  }
  return TINTS[h % TINTS.length];
}

export function initialsFor(name: string): string {
  return (
    String(name || '?')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?'
  );
}

export function Avatar({
  name,
  children,
}: {
  name: string;
  children?: React.ReactNode;
}) {
  return (
    <span className="av" style={{ background: tintFor(name) }} aria-hidden="true">
      {children ?? initialsFor(name)}
    </span>
  );
}
