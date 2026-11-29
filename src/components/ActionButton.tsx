import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { ActionVariant } from '../utils/actionVariants';

export type ActionButtonSize = 'sm' | 'md' | 'lg' | 'tac' | 'icon';

export interface ActionButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant: ActionVariant;
  size?: ActionButtonSize;
  active?: boolean;
  warn?: boolean;
  ariaDisabled?: boolean;
  fullWidth?: boolean;
  label?: ReactNode;
  sublabel?: ReactNode;
  children?: ReactNode;
}

export function ActionButton({
  variant,
  size = 'md',
  active = false,
  warn = false,
  ariaDisabled = false,
  fullWidth = false,
  disabled = false,
  label,
  sublabel,
  children,
  className = '',
  type = 'button',
  ...rest
}: ActionButtonProps) {
  const classes = [
    'sh-btn',
    `sh-btn--${variant}`,
    `sh-btn--${size}`,
    active ? 'sh-btn--active' : '',
    warn ? 'sh-btn--warn' : '',
    fullWidth ? 'w-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      data-variant={variant}
      disabled={disabled}
      aria-disabled={ariaDisabled ? 'true' : undefined}
      className={classes}
      {...rest}
    >
      {children ?? (
        <>
          {label !== undefined && (
            <span className="max-w-full truncate leading-tight">{label}</span>
          )}
          {sublabel !== undefined && (
            <span className="max-w-full truncate text-[11px] font-sans font-semibold opacity-95 sh-tabular leading-none">
              {sublabel}
            </span>
          )}
        </>
      )}
    </button>
  );
}
