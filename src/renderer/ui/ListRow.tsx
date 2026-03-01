import { PropsWithChildren } from 'react';

type ListRowProps = PropsWithChildren<{
  title: string;
  subtitle?: string;
  favicon?: string;
  className?: string;
  onClick?: () => void;
}>;

export const ListRow = ({ title, subtitle, favicon, className = '', onClick, children }: ListRowProps): JSX.Element => (
  <div className={`ui-list-row ${className}`.trim()}>
    <button type="button" className="ui-list-main" onClick={onClick}>
      <span className="ui-list-favicon">{favicon ?? '🌐'}</span>
      <span className="ui-list-copy">
        <span className="ui-list-title">{title}</span>
        {subtitle ? <span className="ui-list-subtitle">{subtitle}</span> : null}
      </span>
    </button>
    {children ? <div className="ui-list-actions">{children}</div> : null}
  </div>
);
