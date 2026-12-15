import React from 'react';

export function StatTile({
  value,
  label,
  dark = false,
  accentValue = false,
}: {
  value: React.ReactNode;
  label: React.ReactNode;
  dark?: boolean;
  accentValue?: boolean;
}) {
  return (
    <div className={`stat${dark ? ' dark' : ''}`}>
      <span className={`numeral${accentValue ? ' acc' : ''}`}>{value}</span>
      <span className="small">{label}</span>
    </div>
  );
}
