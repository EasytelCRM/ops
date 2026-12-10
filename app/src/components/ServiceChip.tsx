/** The services, each with its chip class (coloured like its service badge) and icon. */
const SVC = {
  svc_internet: { cls: 'internet', icon: 'ti-world', label: 'Internet' },
  svc_webex: { cls: 'webex', icon: 'ti-cloud', label: 'Webex' },
  svc_nec: { cls: 'nec', icon: 'ti-device-landline-phone', label: 'TIAB' },
} as const;

export type SvcKey = keyof typeof SVC;

/**
 * One service as a chip you click to turn on or off: a real (hidden) checkbox inside, so
 * keyboard and screen readers treat it as one. Wrap a set in `.svc-chips`.
 */
export function ServiceChip({
  svc,
  checked,
  onChange,
  disabled,
}: {
  svc: SvcKey;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const s = SVC[svc];
  return (
    <label className={`svc-chip ${s.cls}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i className={`ti ${checked ? 'ti-check' : s.icon}`} aria-hidden />
      {s.label}
    </label>
  );
}
