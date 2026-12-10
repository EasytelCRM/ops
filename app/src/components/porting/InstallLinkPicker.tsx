import { fmtDate } from '../../lib/format';
import type { ClientInstall } from '../../hooks/usePorting';

/** "Main office · 3 Dec 2026": the site tells a multi-site install's jobs apart. */
const short = (j: ClientInstall) => `${j.sites?.name || 'Install'} · ${fmtDate(j.created_at)}`;
const long = (j: ClientInstall) =>
  `${short(j)} · ${j.status}${j.due_date ? ` · due ${fmtDate(j.due_date)}` : ''}`;

/**
 * The installs a porting ticket is part of, laid out like the assignee picker: chips with
 * a remove button, and a dropdown to link one more (both sites of a multi-site install can
 * share one port).
 */
export function InstallLinkPicker({
  installs,
  value,
  onChange,
  disabled,
}: {
  installs: ClientInstall[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const byId = (id: string) => installs.find((j) => j.id === id);
  const offered = installs.filter((j) => !value.includes(j.id));

  return (
    <div className="assignee-pick">
      {value.length > 0 ? (
        <div className="assignee-chips">
          {value.map((id) => {
            const j = byId(id);
            const name = j ? short(j) : 'Linked install';
            return (
              <span className="badge badge-blue assignee-chip" key={id} title={j ? long(j) : undefined}>
                {name}
                {!disabled && (
                  <button
                    type="button"
                    aria-label={`Unlink ${name}`}
                    title={`Unlink ${name}`}
                    onClick={() => onChange(value.filter((x) => x !== id))}
                  >
                    <i className="ti ti-x" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      ) : (
        disabled && <div className="assignee-none">Not part of an install</div>
      )}
      {!disabled && (
        <select
          className="fi"
          value=""
          aria-label="Link an install"
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
        >
          <option value="">
            {!installs.length
              ? '— No installs for this client —'
              : value.length
                ? '+ Link another install (another site)'
                : '— Not part of an install — link one'}
          </option>
          {offered.map((j) => (
            <option key={j.id} value={j.id}>
              {long(j)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
