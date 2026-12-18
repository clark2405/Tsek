import React from 'react';

export type ButtonVariant = 'pri' | 'ghost' | 'pill';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  full?: boolean;
  danger?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'pri',
  full = false,
  danger = false,
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'btn',
    variant,
    full ? 'full' : '',
    danger ? 'danger' : '',
    'press',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  flat?: boolean;
}

export function IconButton({
  flat = false,
  className = '',
  type = 'button',
  children,
  ...rest
}: IconButtonProps) {
  const classes = ['icoBtn', flat ? 'flat' : '', 'press', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
