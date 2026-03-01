type ToggleProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
};

export const Toggle = ({ checked, onChange, ariaLabel }: ToggleProps): JSX.Element => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    className={`ui-toggle ${checked ? 'is-on' : ''}`}
    onClick={() => onChange(!checked)}
  >
    <span className="ui-toggle-thumb" />
  </button>
);
