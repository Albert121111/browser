import { ButtonHTMLAttributes, PropsWithChildren } from 'react';

type IconButtonProps = PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement>>;

export const IconButton = ({ className = '', children, ...props }: IconButtonProps): JSX.Element => (
  <button type="button" className={`ui-icon-button ${className}`.trim()} {...props}>
    {children}
  </button>
);
