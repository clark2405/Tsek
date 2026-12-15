export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  small = false,
  ariaLabel,
  className = '',
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  small?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );

  return (
    <div
      className={`seg${small ? ' sm' : ''} ${className}`.trim()}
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
          {opt.label}
        </button>
      ))}
    </div>
  );
}
