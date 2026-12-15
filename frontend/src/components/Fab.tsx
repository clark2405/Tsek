import { Icon, type IconName } from './Icon';

export function Fab({
  icon,
  label,
  onClick,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
}) {
  return (
    <div className="fabSlot">
      <button type="button" className="fab press" onClick={onClick}>
        <span className="plus">
          <Icon name={icon} size={24} strokeWidth={2.4} />
        </span>
        {label}
      </button>
    </div>
  );
}
