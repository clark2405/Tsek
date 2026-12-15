import React from 'react';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

export function ListRow({
  avatarName,
  avatarIcon,
  label,
  meta,
  right,
  selected = false,
  onClick,
}: {
  avatarName: string;
  avatarIcon?: React.ReactNode;
  label: string;
  meta: string;
  right?: React.ReactNode;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`row press${selected ? ' sel' : ''}`}
      onClick={onClick}
    >
      <Avatar name={avatarName}>{avatarIcon}</Avatar>
      <span className="body">
        <span className="lab">{label}</span>
        <span className="meta">{meta}</span>
      </span>
      {right}
      <span className="chev">
        <Icon name="chevronRight" size={18} />
      </span>
    </button>
  );
}
