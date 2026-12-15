import React from 'react';
import type { Tone } from '../core/types';
import { Icon } from './Icon';

export function Chip({
  tone = '',
  id,
  children,
}: {
  tone?: Tone;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <span id={id} className={`chip ${tone}`.trim()}>
      {children}
    </span>
  );
}

export type SyncState = 'browser' | 'account-local' | 'offline' | 'synced';

export function SyncChip({ state }: { state: SyncState }) {
  if (state === 'offline') {
    return (
      <span className="sync warn" role="status">
        Saved on this device, will sync
      </span>
    );
  }
  if (state === 'synced') {
    return (
      <span className="sync ok" role="status">
        <Icon name="cloud" size={14} strokeWidth={2.4} /> Synced
      </span>
    );
  }
  if (state === 'account-local') {
    // Signed in, but exams still live in this browser until Phase 3 sync lands.
    return (
      <span className="sync" role="status">
        Saved on this device
      </span>
    );
  }
  return <span className="sync">This browser only</span>;
}
