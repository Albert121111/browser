import { PropsWithChildren } from 'react';

type GlassCardProps = PropsWithChildren<{
  className?: string;
}>;

export const GlassCard = ({ className = '', children }: GlassCardProps): JSX.Element => (
  <div className={`ui-glass-card ${className}`.trim()}>{children}</div>
);
