export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  small = false,
  bubbles = false,
  ariaLabel,
  className = '',
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  small?: boolean;
  /** Mark each tab with an answer bubble, shaded on the open tab. */
  bubbles?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );

  return (
    <div
      className={`seg${small ? ' sm' : ''}${bubbles ? ' bubbles' : ''} ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
      style={{ '--n': options.length, '--at': activeIndex } as React.CSSProperties}
    >
      <span className="ind" aria-hidden="true" />
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          className="press"
          aria-selected={opt.value === value}
          onClick={() => onChange(opt.value)}
        >
          {bubbles && <span className="segBub" aria-hidden="true" />}
          {opt.label}
        </button>
      ))}
    </div>
  );
}
