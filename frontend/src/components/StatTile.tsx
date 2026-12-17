import React from 'react';

export function StatTile({
  value,
  label,
  dark = false,
  highlight = false,
  accentValue = false,
}: {
  value: React.ReactNode;
  label: React.ReactNode;
  dark?: boolean;
  /** The highlighter tile: one per screen, for the number that matters most. */
  highlight?: boolean;
  accentValue?: boolean;
}) {
  const tone = highlight ? ' hi' : dark ? ' dark' : '';
  return (
    <div className={`stat${tone}`}>
      <span className={`numeral${accentValue ? ' acc' : ''}`}>{value}</span>
      <span className="small">{label}</span>
    </div>
  );
}
