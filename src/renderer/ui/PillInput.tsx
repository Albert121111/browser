import { InputHTMLAttributes } from 'react';

type PillInputProps = InputHTMLAttributes<HTMLInputElement> & {
  large?: boolean;
};

export const PillInput = ({ className = '', large = false, ...props }: PillInputProps): JSX.Element => (
  <input className={`ui-pill-input ${large ? 'ui-pill-input-large' : ''} ${className}`.trim()} {...props} />
);
